// =====================================================================
// LIFORA Smart Pulse Check Engine — Camera + Flashlight PPG Processing
// Includes real-time red-channel photoplethysmography, detrending,
// adaptive peak detection, signal quality scoring, waveform rendering,
// and a clearly labeled interactive simulation fallback for desktop.
// =====================================================================

export class PpgScanner {
  constructor({ videoEl, canvasEl, onUpdate, onComplete, onError }) {
    this.videoEl = videoEl;
    this.canvasEl = canvasEl;
    this.ctx = canvasEl.getContext('2d');
    this.sampleCanvas = document.createElement('canvas');
    this.sampleCanvas.width = 48;
    this.sampleCanvas.height = 48;
    this.sampleCtx = this.sampleCanvas.getContext('2d', { willReadFrequently: true });

    this.onUpdate = onUpdate || (() => {});
    this.onComplete = onComplete || (() => {});
    this.onError = onError || (() => {});

    this.stream = null;
    this.track = null;
    this.torchActive = false;
    this.running = false;
    this.simulated = false;
    this.rafId = null;
    this.durationMs = 15000;
    this.startTime = 0;

    this.rawSamples = []; // { t, val }
    this.wavePoints = []; // normalized [-1..1] for display
    this.peakTimes = [];
    this.lastPeakTime = 0;
    this.estimatedBpm = null;
    this.simTargetBpm = 72;
    this.simPhase = 0;
    this.lastFrameT = 0;

    this.drawIdle();
  }

  async startCamera() {
    this.stop();
    if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) {
      this.onError('Camera access is not supported in this browser. Try the interactive PPG simulation below.');
      return false;
    }

    try {
      let stream;
      try {
        stream = await navigator.mediaDevices.getUserMedia({
          video: { facingMode: { exact: 'environment' }, width: { ideal: 320 }, height: { ideal: 240 } },
          audio: false
        });
      } catch {
        stream = await navigator.mediaDevices.getUserMedia({
          video: { facingMode: 'environment', width: { ideal: 320 }, height: { ideal: 240 } },
          audio: false
        });
      }

      this.stream = stream;
      this.track = stream.getVideoTracks()[0];
      this.videoEl.srcObject = stream;
      await this.videoEl.play();

      // Enable rear torch/flashlight when device supports it
      this.torchActive = false;
      try {
        const caps = typeof this.track.getCapabilities === 'function' ? this.track.getCapabilities() : {};
        if (caps && caps.torch) {
          await this.track.applyConstraints({ advanced: [{ torch: true }] });
          this.torchActive = true;
        }
      } catch {
        this.torchActive = false;
      }

      this.simulated = false;
      this._beginLoop();
      return true;
    } catch (err) {
      this.stop();
      const msg = err && err.name === 'NotAllowedError'
        ? 'Camera permission denied. Allow camera access or use the clearly labeled PPG simulation preview.'
        : 'No rear camera detected on this device. You can still preview the feature using the interactive PPG simulation.';
      this.onError(msg);
      return false;
    }
  }

  startSimulation(targetBpm = 72) {
    this.stop();
    this.simulated = true;
    this.torchActive = false;
    this.simTargetBpm = Math.max(54, Math.min(118, targetBpm));
    this.simPhase = 0;
    this._beginLoop();
  }

  _beginLoop() {
    this.running = true;
    this.startTime = performance.now();
    this.lastFrameT = this.startTime;
    this.rawSamples = [];
    this.wavePoints = [];
    this.peakTimes = [];
    this.lastPeakTime = 0;
    this.estimatedBpm = null;

    const tick = (now) => {
      if (!this.running) return;
      const elapsed = now - this.startTime;
      const progress = Math.min(1, elapsed / this.durationMs);

      let value = 0;
      let fingerDetected = false;

      if (this.simulated) {
        const dt = (now - this.lastFrameT) / 1000;
        this.lastFrameT = now;
        const hz = this.simTargetBpm / 60;
        this.simPhase += dt * hz * Math.PI * 2;
        // Realistic arterial PPG waveform (sharp systolic upstroke + dicrotic notch)
        const ph = (this.simPhase % (Math.PI * 2)) / (Math.PI * 2);
        const systolic = Math.exp(-(((ph - 0.18) / 0.085) ** 2)) * 1.15;
        const dicrotic = Math.exp(-(((ph - 0.44) / 0.11) ** 2)) * 0.42;
        const drift = Math.sin(elapsed * 0.0014) * 0.05;
        const noise = (Math.random() - 0.5) * 0.04;
        value = 180 + (systolic + dicrotic - 0.28 + drift + noise) * 14;
        fingerDetected = true;
      } else {
        const sample = this._sampleVideoRedChannel();
        value = sample.meanRed;
        fingerDetected = sample.fingerDetected;
      }

      this.rawSamples.push({ t: now, val: value });
      if (this.rawSamples.length > 260) this.rawSamples.shift();

      const filtered = this._detrendLast();
      this.wavePoints.push(filtered);
      if (this.wavePoints.length > 180) this.wavePoints.shift();

      const quality = this._computeSignalQuality(fingerDetected);
      if (fingerDetected || this.simulated) {
        this._detectPeaks(now, filtered);
      }

      this._drawWaveform(this.simulated ? '#f59e0b' : (fingerDetected ? '#10b981' : '#f43f5e'));

      this.onUpdate({
        progress,
        bpm: this.estimatedBpm,
        quality,
        fingerDetected,
        torchActive: this.torchActive,
        simulated: this.simulated,
        remainingSec: Math.max(0, Math.ceil((this.durationMs - elapsed) / 1000))
      });

      if (elapsed >= this.durationMs) {
        const finalBpm = this.estimatedBpm || (this.simulated ? this.simTargetBpm : null);
        const result = {
          bpm: finalBpm,
          signalQuality: quality,
          simulated: this.simulated,
          durationSec: Math.round(this.durationMs / 1000),
          peaks: this.peakTimes.length
        };
        this.stop();
        this.onComplete(result);
        return;
      }

      this.rafId = requestAnimationFrame(tick);
    };

    this.rafId = requestAnimationFrame(tick);
  }

  _sampleVideoRedChannel() {
    if (!this.videoEl || this.videoEl.readyState < 2) {
      return { meanRed: 0, fingerDetected: false };
    }
    this.sampleCtx.drawImage(this.videoEl, 0, 0, 48, 48);
    const data = this.sampleCtx.getImageData(0, 0, 48, 48).data;
    let r = 0, g = 0, b = 0;
    const count = data.length / 4;
    for (let i = 0; i < data.length; i += 4) {
      r += data[i];
      g += data[i + 1];
      b += data[i + 2];
    }
    const meanRed = r / count;
    const meanGreen = g / count;
    const meanBlue = b / count;
    // When a fingertip covers the illuminated lens, red dominates strongly
    const fingerDetected = meanRed > 110 && meanRed > meanGreen * 1.35 && meanRed > meanBlue * 1.35;
    return { meanRed, fingerDetected };
  }

  _detrendLast() {
    const n = this.rawSamples.length;
    if (n < 8) return 0;
    const winLong = Math.min(n, 32);
    const winShort = Math.min(n, 5);
    let sumLong = 0;
    for (let i = n - winLong; i < n; i++) sumLong += this.rawSamples[i].val;
    let sumShort = 0;
    for (let i = n - winShort; i < n; i++) sumShort += this.rawSamples[i].val;
    return sumShort / winShort - sumLong / winLong;
  }

  _computeSignalQuality(fingerDetected) {
    if (this.simulated) return 94;
    if (!fingerDetected || this.wavePoints.length < 25) return 18;
    const recent = this.wavePoints.slice(-45);
    const mean = recent.reduce((a, b) => a + b, 0) / recent.length;
    const variance = recent.reduce((a, b) => a + (b - mean) ** 2, 0) / recent.length;
    const std = Math.sqrt(variance);
    if (std < 0.08) return 38;
    if (std > 12) return 45;
    const bpmStability = this.peakTimes.length >= 4 ? 22 : 10;
    return Math.min(96, Math.round(52 + Math.min(22, std * 8) + bpmStability));
  }

  _detectPeaks(now) {
    const w = this.wavePoints;
    const n = w.length;
    if (n < 20) return;
    const recent = w.slice(-60);
    const maxAbs = Math.max(...recent.map(Math.abs), 0.25);
    const threshold = maxAbs * 0.42;
    const prev = w[n - 3];
    const curr = w[n - 2];
    const next = w[n - 1];

    // Refractory period: 330ms (~180 BPM max)
    if (curr > prev && curr > next && curr > threshold && now - this.lastPeakTime > 330) {
      this.lastPeakTime = now;
      this.peakTimes.push(now);
      if (this.peakTimes.length > 14) this.peakTimes.shift();

      if (this.peakTimes.length >= 3) {
        const intervals = [];
        for (let i = 1; i < this.peakTimes.length; i++) {
          const dt = this.peakTimes[i] - this.peakTimes[i - 1];
          if (dt >= 330 && dt <= 1450) intervals.push(dt);
        }
        if (intervals.length >= 2) {
          intervals.sort((a, b) => a - b);
          const median = intervals[Math.floor(intervals.length / 2)];
          const bpm = Math.round(60000 / median);
          if (bpm >= 42 && bpm <= 180) {
            this.estimatedBpm = this.estimatedBpm
              ? Math.round(this.estimatedBpm * 0.65 + bpm * 0.35)
              : bpm;
          }
        }
      }
    }
  }

  _drawWaveform(strokeColor) {
    const canvas = this.canvasEl;
    const ctx = this.ctx;
    const dpr = window.devicePixelRatio || 1;
    const width = canvas.clientWidth || 500;
    const height = canvas.clientHeight || 190;
    if (canvas.width !== Math.round(width * dpr) || canvas.height !== Math.round(height * dpr)) {
      canvas.width = Math.round(width * dpr);
      canvas.height = Math.round(height * dpr);
    }
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.fillStyle = '#0b1016';
    ctx.fillRect(0, 0, width, height);

    // Subtle clinical monitor horizontal guide lines
    ctx.strokeStyle = 'rgba(148, 163, 184, 0.12)';
    ctx.lineWidth = 1;
    for (let y = 1; y < 5; y++) {
      const py = (height / 5) * y;
      ctx.beginPath();
      ctx.moveTo(0, py);
      ctx.lineTo(width, py);
      ctx.stroke();
    }

    const pts = this.wavePoints;
    if (pts.length < 2) return;
    const maxVal = Math.max(...pts.map(Math.abs), 0.5);
    const scaleY = (height * 0.36) / maxVal;
    const midY = height * 0.54;
    const stepX = width / Math.max(1, 179);

    ctx.strokeStyle = strokeColor;
    ctx.lineWidth = 2.6;
    ctx.lineJoin = 'round';
    ctx.lineCap = 'round';
    ctx.beginPath();
    pts.forEach((v, i) => {
      const x = width - (pts.length - 1 - i) * stepX;
      const y = midY - v * scaleY;
      if (i === 0) ctx.moveTo(x, y);
      else ctx.lineTo(x, y);
    });
    ctx.stroke();
  }

  drawIdle() {
    const canvas = this.canvasEl;
    if (!canvas) return;
    const ctx = this.ctx;
    const dpr = window.devicePixelRatio || 1;
    const width = canvas.clientWidth || 500;
    const height = canvas.clientHeight || 190;
    canvas.width = Math.round(width * dpr);
    canvas.height = Math.round(height * dpr);
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.fillStyle = '#0b1016';
    ctx.fillRect(0, 0, width, height);

    ctx.strokeStyle = 'rgba(148, 163, 184, 0.15)';
    ctx.beginPath();
    ctx.moveTo(0, height / 2);
    ctx.lineTo(width, height / 2);
    ctx.stroke();

    ctx.fillStyle = '#64748b';
    ctx.font = '500 13px "JetBrains Mono", monospace';
    ctx.textAlign = 'center';
    ctx.fillText('Ready for PPG signal — press Start below', width / 2, height / 2 - 12);
  }

  stop() {
    this.running = false;
    if (this.rafId) {
      cancelAnimationFrame(this.rafId);
      this.rafId = null;
    }
    if (this.stream) {
      this.stream.getTracks().forEach((tr) => tr.stop());
      this.stream = null;
    }
    this.track = null;
    this.torchActive = false;
    if (this.videoEl) this.videoEl.srcObject = null;
  }
}
