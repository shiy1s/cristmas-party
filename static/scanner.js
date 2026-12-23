(() => {
  const startButton = document.getElementById("startScan");
  const stopButton = document.getElementById("stopScan");
  const imageInput = document.getElementById("qrImage");
  const status = document.getElementById("scannerStatus");
  const resultPanel = document.getElementById("scanResult");
  const decodedText = document.getElementById("decodedText");
  const openResult = document.getElementById("openResult");
  const copyButton = document.getElementById("copyResult");
  const againButton = document.getElementById("scanAgain");

  let scanner = null;
  let lastResult = "";
  let scanning = false;

  function setStatus(message, isError = false) {
    status.textContent = message;
    status.classList.toggle("error", isError);
  }

  function showResult(text) {
    lastResult = String(text || "");
    decodedText.textContent = lastResult;
    resultPanel.classList.remove("hidden");

    openResult.classList.add("hidden");
    try {
      const url = new URL(lastResult);
      if (url.protocol === "http:" || url.protocol === "https:") {
        openResult.href = url.href;
        openResult.classList.remove("hidden");
      }
    } catch (_) {
      // QR content can be plain text; only valid web URLs get an Open link.
    }
    setStatus("Scan complete. Your QR content is shown below.");
  }

  async function stopCamera() {
    if (scanner && scanning) {
      try {
        await scanner.stop();
      } catch (error) {
        console.warn("Could not stop camera cleanly:", error);
      }
    }
    scanning = false;
    startButton.disabled = false;
    stopButton.disabled = true;
  }

  async function startCamera() {
    if (typeof Html5Qrcode === "undefined") {
      setStatus("The QR scanner could not load. Check your internet connection and refresh.", true);
      return;
    }

    resultPanel.classList.add("hidden");
    startButton.disabled = true;
    setStatus("Requesting camera permission…");

    try {
      scanner = scanner || new Html5Qrcode("reader", {
        formatsToSupport: [Html5QrcodeSupportedFormats.QR_CODE],
        verbose: false
      });

      await scanner.start(
        { facingMode: "environment" },
        { fps: 10, qrbox: { width: 250, height: 250 }, aspectRatio: 1 },
        async (text) => {
          if (!scanning) return;
          await stopCamera();
          showResult(text);
        },
        () => {}
      );

      scanning = true;
      stopButton.disabled = false;
      startButton.disabled = true;
      setStatus("Camera is active. Point it at a QR code.");
    } catch (error) {
      scanning = false;
      startButton.disabled = false;
      stopButton.disabled = true;
      const message = error && error.message ? error.message : String(error);
      setStatus("Could not start the camera. Allow camera access in your browser settings and try again. " + message, true);
    }
  }

  startButton.addEventListener("click", startCamera);
  stopButton.addEventListener("click", async () => {
    await stopCamera();
    setStatus("Camera stopped.");
  });

  imageInput.addEventListener("change", async () => {
    const file = imageInput.files && imageInput.files[0];
    if (!file) return;

    await stopCamera();
    resultPanel.classList.add("hidden");
    setStatus("Reading QR code from image…");

    try {
      scanner = scanner || new Html5Qrcode("reader", {
        formatsToSupport: [Html5QrcodeSupportedFormats.QR_CODE],
        verbose: false
      });
      const text = await scanner.scanFile(file, true);
      showResult(text);
    } catch (error) {
      setStatus("No readable QR code was found in that image. Try a clearer picture.", true);
    } finally {
      imageInput.value = "";
    }
  });

  copyButton.addEventListener("click", async () => {
    if (!lastResult) return;
    try {
      await navigator.clipboard.writeText(lastResult);
      copyButton.textContent = "Copied ✓";
      setTimeout(() => { copyButton.textContent = "Copy result"; }, 1600);
    } catch (_) {
      setStatus("Clipboard access was blocked by the browser. Select and copy the result manually.", true);
    }
  });

  againButton.addEventListener("click", () => {
    resultPanel.classList.add("hidden");
    setStatus("Ready. Start the camera or choose an image.");
  });

  window.addEventListener("pagehide", () => {
    if (scanner && scanning) scanner.stop().catch(() => {});
  });
})();