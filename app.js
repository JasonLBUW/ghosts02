const startButton = document.querySelector("#startButton");
const stopButton = document.querySelector("#stopButton");
const streamUrlInput = document.querySelector("#streamUrl");
const wavFileInput = document.querySelector("#wavFile");
const streamGainInput = document.querySelector("#streamGain");
const wavGainInput = document.querySelector("#wavGain");
const loopWavInput = document.querySelector("#loopWav");
const sampleRateLabel = document.querySelector("#sampleRate");
const visibleRangeLabel = document.querySelector("#visibleRange");
const wavStatusLabel = document.querySelector("#wavStatus");
const fftSizeLabel = document.querySelector("#fftSize");
const warning = document.querySelector("#warning");
const spectrogram = document.querySelector("#spectrogram");
const axis = document.querySelector("#axis");
const specCtx = spectrogram.getContext("2d", { alpha: false });
const axisCtx = axis.getContext("2d");

const targetTopHz = 48000;
const fftSize = 32768;

let audioContext = null;
let analyser = null;
let streamAudio = null;
let streamSource = null;
let wavSource = null;
let mixBus = null;
let streamGainNode = null;
let wavGainNode = null;
let animationId = null;
let frequencyData = null;
let wavBuffer = null;
let visibleTopHz = targetTopHz;
let lastDraw = 0;

fftSizeLabel.textContent = fftSize.toLocaleString();
paintIdle();

startButton.addEventListener("click", startMix);
stopButton.addEventListener("click", stopMix);
streamGainInput.addEventListener("input", () => {
  if (streamGainNode) streamGainNode.gain.value = Number(streamGainInput.value);
});
wavGainInput.addEventListener("input", () => {
  if (wavGainNode) wavGainNode.gain.value = Number(wavGainInput.value);
});
wavFileInput.addEventListener("change", () => {
  const file = wavFileInput.files?.[0];
  wavStatusLabel.textContent = file ? file.name : "None";
});

window.addEventListener("resize", () => {
  resizeCanvases();
  drawAxis();
});

async function startMix() {
  stopMix();

  try {
    hideWarning();
    audioContext = await createAudioContext();

    analyser = audioContext.createAnalyser();
    analyser.fftSize = fftSize;
    analyser.minDecibels = -118;
    analyser.maxDecibels = -18;
    analyser.smoothingTimeConstant = 0;

    mixBus = audioContext.createGain();
    mixBus.gain.value = 0.9;
    mixBus.connect(analyser);
    mixBus.connect(audioContext.destination);

    streamGainNode = audioContext.createGain();
    streamGainNode.gain.value = Number(streamGainInput.value);
    streamGainNode.connect(mixBus);

    wavGainNode = audioContext.createGain();
    wavGainNode.gain.value = Number(wavGainInput.value);
    wavGainNode.connect(mixBus);

    await connectStream();
    await connectWav();

    frequencyData = new Uint8Array(analyser.frequencyBinCount);
    visibleTopHz = Math.min(targetTopHz, audioContext.sampleRate / 2);
    updateStatus();
    resizeCanvases();
    clearSpectrogram();
    drawAxis();
    setButtons(true);
    animationId = requestAnimationFrame(drawFrame);
  } catch (error) {
    stopMix();
    showWarning(error.message || "The mix could not be started.");
  }
}

async function createAudioContext() {
  const AudioContextClass = window.AudioContext || window.webkitAudioContext;
  if (!AudioContextClass) {
    throw new Error("This browser does not support Web Audio.");
  }

  const context = new AudioContextClass({
    sampleRate: 96000,
    latencyHint: "interactive"
  });

  if (context.state === "suspended") {
    await context.resume();
  }

  return context;
}

async function connectStream() {
  streamAudio = new Audio();
  streamAudio.crossOrigin = "anonymous";
  streamAudio.src = streamUrlInput.value.trim();
  streamAudio.preload = "none";
  streamAudio.autoplay = false;

  streamSource = audioContext.createMediaElementSource(streamAudio);
  streamSource.connect(streamGainNode);

  try {
    await streamAudio.play();
  } catch (error) {
    throw new Error(
      "The stream could not start. The stream server may be blocking browser/CORS access, or the browser may require another click."
    );
  }
}

async function connectWav() {
  const file = wavFileInput.files?.[0];
  if (!file) {
    wavStatusLabel.textContent = "None";
    return;
  }

  const arrayBuffer = await file.arrayBuffer();
  wavBuffer = await audioContext.decodeAudioData(arrayBuffer);
  wavStatusLabel.textContent = `${file.name} (${wavBuffer.sampleRate.toLocaleString()} Hz)`;

  if (wavBuffer.sampleRate < 96000) {
    showWarning(
      `The selected WAV is ${wavBuffer.sampleRate.toLocaleString()} Hz, so it cannot contain true content up to 48 kHz. Use a 96 kHz or 192 kHz WAV for the high-frequency part.`
    );
  }

  wavSource = audioContext.createBufferSource();
  wavSource.buffer = wavBuffer;
  wavSource.loop = loopWavInput.checked;
  wavSource.connect(wavGainNode);
  wavSource.start();
}

function stopMix() {
  if (animationId) {
    cancelAnimationFrame(animationId);
  }

  animationId = null;

  if (streamAudio) {
    streamAudio.pause();
    streamAudio.removeAttribute("src");
    streamAudio.load();
  }

  if (wavSource) {
    try {
      wavSource.stop();
    } catch (_) {
      // Already stopped sources throw in some browsers.
    }
  }

  if (audioContext && audioContext.state !== "closed") {
    audioContext.close();
  }

  audioContext = null;
  analyser = null;
  streamAudio = null;
  streamSource = null;
  wavSource = null;
  mixBus = null;
  streamGainNode = null;
  wavGainNode = null;
  frequencyData = null;
  wavBuffer = null;
  setButtons(false);
}

function drawFrame(now) {
  animationId = requestAnimationFrame(drawFrame);

  if (!analyser || !frequencyData) {
    return;
  }

  if (now - lastDraw < 33) {
    return;
  }

  lastDraw = now;
  analyser.getByteFrequencyData(frequencyData);

  const width = spectrogram.width;
  const height = spectrogram.height;
  const nyquist = audioContext.sampleRate / 2;
  const visibleBins = Math.max(1, Math.floor((visibleTopHz / nyquist) * frequencyData.length));

  specCtx.drawImage(spectrogram, 1, 0, width - 1, height, 0, 0, width - 1, height);

  for (let y = 0; y < height; y += 1) {
    const bin = Math.min(
      visibleBins - 1,
      Math.floor(((height - 1 - y) / (height - 1)) * visibleBins)
    );
    specCtx.fillStyle = colorForLevel(frequencyData[bin]);
    specCtx.fillRect(width - 1, y, 1, 1);
  }
}

function colorForLevel(value) {
  const x = value / 255;
  const r = Math.round(8 + 247 * smoothstep(0.48, 1, x));
  const g = Math.round(12 + 210 * smoothstep(0.16, 0.88, x));
  const b = Math.round(18 + 230 * smoothstep(0.02, 0.55, x) - 120 * smoothstep(0.72, 1, x));
  return `rgb(${r}, ${g}, ${Math.max(0, b)})`;
}

function smoothstep(edge0, edge1, x) {
  const t = Math.min(1, Math.max(0, (x - edge0) / (edge1 - edge0)));
  return t * t * (3 - 2 * t);
}

function resizeCanvases() {
  const ratio = window.devicePixelRatio || 1;
  const rect = spectrogram.parentElement.getBoundingClientRect();
  const width = Math.max(1, Math.round(rect.width * ratio));
  const height = Math.max(1, Math.round(rect.height * ratio));

  if (spectrogram.width === width && spectrogram.height === height) {
    return;
  }

  spectrogram.width = width;
  spectrogram.height = height;
  axis.width = width;
  axis.height = height;
  clearSpectrogram();
}

function clearSpectrogram() {
  specCtx.fillStyle = "#060708";
  specCtx.fillRect(0, 0, spectrogram.width, spectrogram.height);
}

function drawAxis() {
  const width = axis.width;
  const height = axis.height;
  const ratio = window.devicePixelRatio || 1;
  const labelPad = 58 * ratio;
  const rightPad = 10 * ratio;

  axisCtx.clearRect(0, 0, width, height);
  axisCtx.font = `${12 * ratio}px system-ui, -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif`;
  axisCtx.textBaseline = "middle";
  axisCtx.lineWidth = 1 * ratio;

  const step = visibleTopHz > 24000 ? 12000 : 6000;
  for (let hz = 0; hz <= visibleTopHz; hz += step) {
    const y = height - (hz / visibleTopHz) * height;
    axisCtx.strokeStyle = hz === 0 ? "rgba(255,255,255,0.36)" : "rgba(255,255,255,0.13)";
    axisCtx.beginPath();
    axisCtx.moveTo(labelPad, y);
    axisCtx.lineTo(width - rightPad, y);
    axisCtx.stroke();

    axisCtx.fillStyle = "rgba(239,244,241,0.88)";
    axisCtx.textAlign = "right";
    axisCtx.fillText(`${Math.round(hz / 1000)} kHz`, labelPad - 9 * ratio, y);
  }

  axisCtx.strokeStyle = "rgba(94, 215, 255, 0.72)";
  axisCtx.beginPath();
  axisCtx.moveTo(labelPad, 0);
  axisCtx.lineTo(labelPad, height);
  axisCtx.stroke();
}

function updateStatus() {
  const sampleRate = audioContext.sampleRate;
  const visibleKhz = visibleTopHz / 1000;

  sampleRateLabel.textContent = `${sampleRate.toLocaleString()} Hz`;
  visibleRangeLabel.textContent = `0-${visibleKhz.toFixed(0)} kHz`;

  if (visibleTopHz < targetTopHz) {
    showWarning(
      `This browser/device is running at ${sampleRate.toLocaleString()} Hz, so the spectrogram and playback can only reach ${visibleKhz.toFixed(0)} kHz. A true 48 kHz band needs a 96 kHz or higher output path.`
    );
  }
}

function setButtons(isRunning) {
  startButton.disabled = isRunning;
  stopButton.disabled = !isRunning;
  streamUrlInput.disabled = isRunning;
  wavFileInput.disabled = isRunning;
  loopWavInput.disabled = isRunning;
}

function showWarning(message) {
  warning.hidden = false;
  warning.textContent = message;
}

function hideWarning() {
  warning.hidden = true;
  warning.textContent = "";
}

function paintIdle() {
  resizeCanvases();

  const width = spectrogram.width;
  const height = spectrogram.height;
  const gradient = specCtx.createLinearGradient(0, 0, width, height);
  gradient.addColorStop(0, "#0c1517");
  gradient.addColorStop(0.5, "#07090b");
  gradient.addColorStop(1, "#11100b");
  specCtx.fillStyle = gradient;
  specCtx.fillRect(0, 0, width, height);

  visibleTopHz = targetTopHz;
  drawAxis();
}
