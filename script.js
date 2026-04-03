const startBtn = document.getElementById("startBtn");
const pauseBtn = document.getElementById("pauseBtn");
const stopBtn = document.getElementById("stopBtn");
const audioToggle = document.getElementById("audioToggle");
const statusPill = document.getElementById("statusPill");
const message = document.getElementById("message");
const timer = document.getElementById("timer");
const preview = document.getElementById("preview");
const downloadLink = document.getElementById("downloadLink");
const formatNotice = document.getElementById("formatNotice");

let mediaRecorder = null;
let recordedChunks = [];
let captureStream = null;
let tickInterval = null;
let startedAt = 0;
let pausedMs = 0;
let pauseStartedAt = 0;
let selectedFormat = null;
let lastPreviewUrl = "";

function setStatus(text) {
  statusPill.textContent = text;
}

function setMessage(text) {
  message.textContent = text;
}

function updateButtons(state) {
  const states = {
    idle: { start: false, pause: true, stop: true },
    recording: { start: true, pause: false, stop: false },
    paused: { start: true, pause: false, stop: false },
  };

  const next = states[state];
  startBtn.disabled = next.start;
  pauseBtn.disabled = next.pause;
  stopBtn.disabled = next.stop;
}

function formatTime(ms) {
  const totalSeconds = Math.max(0, Math.floor(ms / 1000));
  const minutes = String(Math.floor(totalSeconds / 60)).padStart(2, "0");
  const seconds = String(totalSeconds % 60).padStart(2, "0");
  return `${minutes}:${seconds}`;
}

function getElapsed() {
  if (!startedAt) return 0;

  if (pauseStartedAt) {
    return pauseStartedAt - startedAt - pausedMs;
  }

  return Date.now() - startedAt - pausedMs;
}

function startTimer() {
  clearInterval(tickInterval);
  tickInterval = setInterval(() => {
    timer.textContent = formatTime(getElapsed());
  }, 250);
}

function resetTimer() {
  clearInterval(tickInterval);
  tickInterval = null;
  startedAt = 0;
  pausedMs = 0;
  pauseStartedAt = 0;
  timer.textContent = "00:00";
}

function stopTracks() {
  if (!captureStream) return;
  captureStream.getTracks().forEach((track) => track.stop());
  captureStream = null;
}

function pickBestFormat() {
  const candidates = [
    {
      mimeType: "video/mp4;codecs=avc1.42E01E,mp4a.40.2",
      extension: "mp4",
      isMp4: true,
    },
    {
      mimeType: "video/mp4",
      extension: "mp4",
      isMp4: true,
    },
    {
      mimeType: "video/webm;codecs=vp9,opus",
      extension: "webm",
      isMp4: false,
    },
    {
      mimeType: "video/webm;codecs=vp8,opus",
      extension: "webm",
      isMp4: false,
    },
    {
      mimeType: "video/webm",
      extension: "webm",
      isMp4: false,
    },
  ];

  return candidates.find((item) =>
    MediaRecorder.isTypeSupported(item.mimeType),
  );
}

function updateFormatNotice(format) {
  if (!format) {
    formatNotice.textContent =
      "Este navegador no soporta un formato de grabacion compatible.";
    formatNotice.classList.add("format-notice--warn");
    return;
  }

  if (format.isMp4) {
    formatNotice.textContent =
      "Tu navegador permite descargar la grabacion como MP4.";
    formatNotice.classList.remove("format-notice--warn");
    return;
  }

  formatNotice.textContent =
    "MP4 no esta disponible en este navegador. La descarga sera en WebM.";
  formatNotice.classList.add("format-notice--warn");
}

async function startRecording() {
  try {
    selectedFormat = pickBestFormat();
    updateFormatNotice(selectedFormat);

    if (!selectedFormat) {
      throw new Error("No hay formatos compatibles para MediaRecorder.");
    }

    preview.removeAttribute("src");
    preview.srcObject = null;
    downloadLink.hidden = true;
    recordedChunks = [];

    captureStream = await navigator.mediaDevices.getDisplayMedia({
      video: {
        cursor: "always",
        displaySurface: "window",
      },
      audio: audioToggle.checked,
      selfBrowserSurface: "include",
      surfaceSwitching: "include",
    });

    mediaRecorder = new MediaRecorder(captureStream, {
      mimeType: selectedFormat.mimeType,
    });

    mediaRecorder.addEventListener("dataavailable", (event) => {
      if (event.data && event.data.size > 0) {
        recordedChunks.push(event.data);
      }
    });

    mediaRecorder.addEventListener("stop", () => {
      const blob = new Blob(recordedChunks, {
        type: mediaRecorder.mimeType || selectedFormat.mimeType,
      });

      if (lastPreviewUrl) {
        URL.revokeObjectURL(lastPreviewUrl);
      }

      const url = URL.createObjectURL(blob);
      lastPreviewUrl = url;

      preview.src = url;
      preview.controls = true;

      downloadLink.href = url;
      downloadLink.hidden = false;
      downloadLink.download = `grabacion-${Date.now()}.${selectedFormat.extension}`;

      stopTracks();
      setStatus("Listo");
      setMessage("Grabacion finalizada. Puedes reproducirla o descargarla.");
      updateButtons("idle");
      resetTimer();
      pauseBtn.textContent = "Pausar";
      mediaRecorder = null;
    });

    captureStream.getVideoTracks()[0].addEventListener("ended", () => {
      if (mediaRecorder && mediaRecorder.state !== "inactive") {
        mediaRecorder.stop();
      }
    });

    mediaRecorder.start(1000);
    startedAt = Date.now();
    pausedMs = 0;
    pauseStartedAt = 0;
    startTimer();

    setStatus("Grabando");
    setMessage(
      "Grabacion en curso. Comparte la pantalla o ventana que prefieras.",
    );
    pauseBtn.textContent = "Pausar";
    updateButtons("recording");
  } catch (error) {
    stopTracks();
    updateButtons("idle");
    resetTimer();
    setStatus("Error");

    if (error.name === "NotAllowedError") {
      setMessage("Permiso denegado. Debes autorizar el acceso a la pantalla.");
      return;
    }

    if (error.name === "NotFoundError") {
      setMessage("No se encontro una fuente de captura disponible.");
      return;
    }

    setMessage(`No se pudo iniciar la grabacion: ${error.message}`);
  }
}

function togglePause() {
  if (!mediaRecorder) return;

  if (mediaRecorder.state === "recording") {
    mediaRecorder.pause();
    pauseStartedAt = Date.now();
    setStatus("Pausado");
    setMessage("Grabacion en pausa.");
    pauseBtn.textContent = "Reanudar";
    updateButtons("paused");
    return;
  }

  if (mediaRecorder.state === "paused") {
    mediaRecorder.resume();
    if (pauseStartedAt) {
      pausedMs += Date.now() - pauseStartedAt;
      pauseStartedAt = 0;
    }
    setStatus("Grabando");
    setMessage("Grabacion reanudada.");
    pauseBtn.textContent = "Pausar";
    updateButtons("recording");
  }
}

function stopRecording() {
  if (!mediaRecorder || mediaRecorder.state === "inactive") return;
  mediaRecorder.stop();
}

startBtn.addEventListener("click", startRecording);
pauseBtn.addEventListener("click", togglePause);
stopBtn.addEventListener("click", stopRecording);

updateFormatNotice(pickBestFormat());
updateButtons("idle");
setMessage("Listo para grabar.");
