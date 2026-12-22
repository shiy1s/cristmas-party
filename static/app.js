(() => {
  const wheel = document.getElementById("wheel");
  const select = document.getElementById("participant");
  const button = document.getElementById("spinButton");
  const result = document.getElementById("result");
  const friendName = document.getElementById("friendName");
  const errorMessage = document.getElementById("errorMessage");
  const remaining = document.getElementById("remaining");
  let spinning = false;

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
    wheel.classList.remove("spin-animation");
    void wheel.offsetWidth;
    wheel.classList.add("spin-animation");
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
      window.setTimeout(() => {
        friendName.textContent = data.friend;
        result.classList.remove("hidden");
        remaining.textContent = data.remaining === 0
          ? "Everyone has picked their Christmas friend!"
          : data.remaining + " player(s) still waiting.";
        button.textContent = "Pick completed ✓";
        button.disabled = true;
      }, 3600);
    } catch (error) {
      wheel.classList.remove("spin-animation");
      errorMessage.textContent = error.message;
      select.disabled = false;
      button.disabled = false;
      button.innerHTML = "<span>🎡</span> Pick My Christmas Friend";
      spinning = false;
    }
  });
})();