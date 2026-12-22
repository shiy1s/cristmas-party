(() => {
  const wheel = document.getElementById("wheel");
  const wheelNames = document.getElementById("wheelNames");
  const select = document.getElementById("participant");
  const button = document.getElementById("spinButton");
  const result = document.getElementById("result");
  const friendName = document.getElementById("friendName");
  const errorMessage = document.getElementById("errorMessage");
  const remaining = document.getElementById("remaining");
  const SPIN_DURATION = 5800;
  let spinning = false;
  let audioContext = null;
  let soundTimer = null;

  // Give each participant one equal pie slice and point their label inward.
  const labels = wheelNames ? [...wheelNames.querySelectorAll("span")] : [];
  const sliceColors = ["#b9273c", "#1d704b", "#d69b32", "#285b85", "#8b477d", "#397d78"];
  if (labels.length) {
    const slice = 360 / labels.length;
    const stops = labels.map((_, index) => {
      const start = index * slice;
      const end = (index + 1) * slice;
      return `${sliceColors[index % sliceColors.length]} ${start}deg ${end}deg`;
    });
    wheel.style.background = `conic-gradient(from ${-slice / 2}deg, ${stops.join(",")})`;
    labels.forEach((label, index) => {
      const angle = (index * slice - 90) * Math.PI / 180;
      const radius = 31;
      label.style.left = `${50 + Math.cos(angle) * radius}%`;
      label.style.top = `${50 + Math.sin(angle) * radius}%`;
      label.style.transform = `translate(-50%, -50%) rotate(${index * slice + 90}deg)`;
    });
  }

  function playTick() {
    if (!audioContext) return;
    const oscillator = audioContext.createOscillator();
    const gain = audioContext.createGain();
    oscillator.type = "square";
    oscillator.frequency.value = 1050;
    gain.gain.setValueAtTime(0.0001, audioContext.currentTime);
    gain.gain.exponentialRampToValueAtTime(0.045, audioContext.currentTime + 0.004);
    gain.gain.exponentialRampToValueAtTime(0.0001, audioContext.currentTime + 0.035);
    oscillator.connect(gain);
    gain.connect(audioContext.destination);
    oscillator.start();
    oscillator.stop(audioContext.currentTime + 0.04);
  }

  function startWheelSound() {
    const startedAt = performance.now();
    const tick = () => {
      const elapsed = performance.now() - startedAt;
      if (elapsed >= SPIN_DURATION) {
        soundTimer = null;
        return;
      }
      playTick();
      // The ticks become progressively slower as the wheel loses speed.
      const progress = elapsed / SPIN_DURATION;
      const nextDelay = 65 + Math.pow(progress, 2.2) * 440;
      soundTimer = window.setTimeout(tick, nextDelay);
    };
    tick();
  }

  function stopWheelSound() {
    if (soundTimer !== null) window.clearTimeout(soundTimer);
    soundTimer = null;
  }

  function waitForWheelToStop() {
    return new Promise(resolve => {
      wheel.addEventListener("animationend", resolve, { once: true });
    });
  }

  button?.addEventListener("click", async () => {
    if (spinning || !select.value) {
      if (!select.value) errorMessage.textContent = "Choose your name first.";
      return;
    }

    spinning = true;
    button.disabled = true;
    select.disabled = true;
    errorMessage.textContent = "";
    result.classList.add("hidden");
    button.innerHTML = "<span>✨</span> Picking your friend...";

    try {
      const body = new URLSearchParams({ participant_id: select.value });
      const response = await fetch("/api/pick", {
        method: "POST",
        headers: {
          "Content-Type": "application/x-www-form-urlencoded",
          "X-CSRF-Token": window.GAME_CONFIG.csrfToken
        },
        body
      });
      const data = await response.json();
      if (!response.ok) throw new Error(data.error || "Could not complete the draw.");

      // Audio starts only after the user's click, so the browser permits it.
      try {
        const AudioContextClass = window.AudioContext || window.webkitAudioContext;
        if (AudioContextClass) {
          audioContext = audioContext || new AudioContextClass();
          if (audioContext.state === "suspended") await audioContext.resume();
          startWheelSound();
        }
      } catch (audioError) {
        console.info("Wheel sound is unavailable in this browser.", audioError);
      }

      // Aim the fixed top pointer at the exact centre of the assigned friend's slice.
      const friendIndex = labels.findIndex(label =>
        label.textContent.trim().toLocaleLowerCase() === String(data.friend).trim().toLocaleLowerCase()
      );
      if (friendIndex < 0) {
        throw new Error("The assigned friend is missing from the wheel. Refresh the page and try again.");
      }
      const sliceAngle = 360 / labels.length;
      const targetAngle = (360 - friendIndex * sliceAngle) % 360;
      const fullTurns = 5;
      const finalRotation = fullTurns * 360 + targetAngle;

      wheel.classList.remove("spin-animation");
      wheel.style.transform = "rotate(0deg)";
      wheel.style.setProperty("--spin-to", `${finalRotation}deg`);
      void wheel.offsetWidth;
      const stopped = waitForWheelToStop();
      wheel.classList.add("spin-animation");
      await stopped;
      stopWheelSound();

      friendName.textContent = data.friend;
      result.classList.remove("hidden");
      remaining.textContent = data.remaining === 0
        ? "Everyone has picked their Christmas friend!"
        : data.remaining + " player(s) still waiting.";
      button.textContent = "Pick completed ✓";
      button.disabled = true;
    } catch (error) {
      stopWheelSound();
      wheel.classList.remove("spin-animation");
      errorMessage.textContent = error.message;
      select.disabled = false;
      button.disabled = false;
      button.innerHTML = "<span>🎡</span> Pick My Christmas Friend";
      spinning = false;
    }
  });
})();