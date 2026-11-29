// Playground (/playground/): one small example of each browser feature that
// needs its own automation API. Every example writes what happened into a
// "result" line (data-testid ending in -result), so tests have something to
// assert.
(() => {
  const byTestId = (id, root = document) => root.querySelector(`[data-testid="${id}"]`);
  const allByTestId = (id, root = document) => [...root.querySelectorAll(`[data-testid="${id}"]`)];
  const say = (id, text) => {
    byTestId(id).textContent = text;
  };

  // ---------- Dialogs ----------

  byTestId("pg-alert-button").addEventListener("click", () => {
    alert("Hello from the playground!");
    say("pg-dialog-result", "You closed the alert.");
  });
  byTestId("pg-confirm-button").addEventListener("click", () => {
    const ok = confirm("Delete the practice file?");
    say("pg-dialog-result", ok ? "You confirmed." : "You cancelled.");
  });
  byTestId("pg-prompt-button").addEventListener("click", () => {
    const name = prompt("What's your name?", "Tester");
    say("pg-dialog-result", name === null ? "You cancelled the prompt." : `You entered “${name}”.`);
  });
  byTestId("pg-delayed-alert-button").addEventListener("click", () => {
    say("pg-dialog-result", "Waiting for the alert…");
    setTimeout(() => {
      alert("This alert took 2 seconds to appear.");
      say("pg-dialog-result", "You closed the late alert.");
    }, 2000);
  });

  // ---------- Tabs and windows ----------

  byTestId("pg-new-tab-link").addEventListener("click", () => {
    say("pg-window-result", "Opened a new tab.");
  });
  byTestId("pg-popup-button").addEventListener("click", () => {
    const popup = window.open("/playground/popup.html", "pg-popup", "width=480,height=400");
    say("pg-window-result", popup ? "Opened a popup. Type a message in it and send it back." : "The browser blocked the popup.");
  });
  // The popup sends its message with postMessage
  window.addEventListener("message", (e) => {
    if (e.origin !== window.location.origin || !e.data || e.data.type !== "pg-popup") return;
    say("pg-window-result", `The popup said: “${e.data.text}”`);
  });

  // ---------- Shadow DOM ----------

  // Custom properties (var(--...)) reach inside a shadow root; ordinary styles don't
  class Greeter extends HTMLElement {
    connectedCallback() {
      if (this.shadowRoot) return;
      const root = this.attachShadow({ mode: "open" });
      root.innerHTML = `
        <style>
          :host { display: block; }
          .row { display: flex; gap: 8px; }
          input { flex: 1; min-width: 0; height: 34px; padding: 0 10px; font: inherit; font-size: 14px; color: var(--text);
            background: var(--surface); border: 1px solid var(--border-strong); border-radius: var(--radius); }
          input:focus { outline: none; border-color: var(--focus); box-shadow: 0 0 0 3px var(--focus-ring); }
          button { height: 34px; padding: 0 12px; font: inherit; font-size: 13px; font-weight: 500; cursor: pointer;
            color: var(--on-primary); background: var(--primary); border: 0; border-radius: var(--radius); }
          p { margin: 10px 0 0; font-size: 13.5px; color: var(--text-2); }
        </style>
        <label for="name" style="display:block;margin-bottom:6px;font-size:13px;font-weight:500">Your name</label>
        <div class="row">
          <input id="name" data-testid="shadow-input" autocomplete="off" />
          <button type="button" data-testid="shadow-button">Greet</button>
        </div>
        <p data-testid="shadow-result" aria-live="polite">Type a name and press Greet.</p>`;
      const input = root.querySelector("input");
      const result = root.querySelector("p");
      const greet = () => {
        const name = input.value.trim();
        result.textContent = name ? `Hello, ${name}!` : "Type a name first.";
      };
      root.querySelector("button").addEventListener("click", greet);
      input.addEventListener("keydown", (e) => {
        if (e.key === "Enter") greet();
      });
    }
  }
  customElements.define("pg-greeter", Greeter);

  // ---------- Drag and drop: native HTML5 ----------

  const board = document.querySelector(".pg-board");
  const initialCards = [...board.querySelectorAll(".pg-dcard")];
  let draggedId = null;

  board.addEventListener("dragstart", (e) => {
    const card = e.target.closest(".pg-dcard");
    if (!card) return;
    draggedId = card.dataset.id;
    e.dataTransfer.setData("text/plain", draggedId);
    e.dataTransfer.effectAllowed = "move";
    card.classList.add("is-dragging");
  });
  board.addEventListener("dragend", (e) => {
    const card = e.target.closest(".pg-dcard");
    if (card) card.classList.remove("is-dragging");
    board.querySelectorAll(".pg-column").forEach((column) => column.classList.remove("is-over"));
  });
  board.querySelectorAll(".pg-column").forEach((column) => {
    // Without preventDefault on dragover, the browser won't allow a drop here
    column.addEventListener("dragover", (e) => {
      e.preventDefault();
      e.dataTransfer.dropEffect = "move";
      column.classList.add("is-over");
    });
    column.addEventListener("dragleave", (e) => {
      if (!column.contains(e.relatedTarget)) column.classList.remove("is-over");
    });
    column.addEventListener("drop", (e) => {
      e.preventDefault();
      column.classList.remove("is-over");
      const id = e.dataTransfer.getData("text/plain") || draggedId;
      const card = board.querySelector(`.pg-dcard[data-id="${CSS.escape(id)}"]`);
      if (!card) return;
      column.querySelector(".pg-cards").appendChild(card);
      const where = column.querySelector(".pg-column-title").textContent;
      say("pg-drag-result", `Moved “${card.textContent}” to ${where}.`);
    });
  });

  // ---------- Drag and drop: pointer-based sortable list ----------
  //
  // Built on pointer events, not the HTML5 drag API, like most sortable
  // libraries. Alt + arrow keys move the focused item too.

  const sortable = byTestId("pg-sortable-list");
  const initialOrder = [...sortable.children];
  let dragging = null;

  const order = () => [...sortable.children].map((item) => item.dataset.value);
  function showOrder() {
    say("pg-sortable-order", order().join(", "));
  }

  sortable.addEventListener("pointerdown", (e) => {
    const item = e.target.closest(".pg-sort-item");
    if (!item || e.button !== 0) return;
    e.preventDefault();
    dragging = { item, before: order().join(",") };
    item.setPointerCapture(e.pointerId);
    item.classList.add("is-dragging");
  });
  sortable.addEventListener("pointermove", (e) => {
    if (!dragging) return;
    // Put the item before the first other item whose middle is below the pointer
    const others = [...sortable.children].filter((item) => item !== dragging.item);
    const next = others.find((item) => {
      const box = item.getBoundingClientRect();
      return e.clientY < box.top + box.height / 2;
    });
    if (next) sortable.insertBefore(dragging.item, next);
    else sortable.appendChild(dragging.item);
  });
  const endDrag = () => {
    if (!dragging) return;
    dragging.item.classList.remove("is-dragging");
    if (order().join(",") !== dragging.before) {
      showOrder();
      say("pg-drag-result", `Moved “${dragging.item.dataset.value}” to position ${order().indexOf(dragging.item.dataset.value) + 1}.`);
    }
    dragging = null;
  };
  sortable.addEventListener("pointerup", endDrag);
  sortable.addEventListener("pointercancel", endDrag);
  sortable.addEventListener("keydown", (e) => {
    const item = e.target.closest(".pg-sort-item");
    if (!item || !e.altKey || (e.key !== "ArrowUp" && e.key !== "ArrowDown")) return;
    e.preventDefault();
    if (e.key === "ArrowUp" && item.previousElementSibling) sortable.insertBefore(item, item.previousElementSibling);
    if (e.key === "ArrowDown" && item.nextElementSibling) sortable.insertBefore(item.nextElementSibling, item);
    item.focus();
    showOrder();
    say("pg-drag-result", `Moved “${item.dataset.value}” to position ${order().indexOf(item.dataset.value) + 1}.`);
  });

  byTestId("pg-drag-reset").addEventListener("click", () => {
    const todo = board.querySelector('[data-column-list="todo"]');
    initialCards.forEach((card) => todo.appendChild(card));
    initialOrder.forEach((item) => sortable.appendChild(item));
    showOrder();
    say("pg-drag-result", "Reset.");
  });
  showOrder();

  // ---------- Mouse: hover menu, right-click menu, double-click ----------

  // The hover menu opens with CSS (:hover, :focus-within); clicking an item reports it
  byTestId("pg-hover-menu").addEventListener("click", (e) => {
    const item = e.target.closest("[data-value]");
    if (!item) return;
    // Let go of focus, or :focus-within would keep the menu open after the mouse leaves
    item.blur();
    say("pg-mouse-result", `Hover menu: ${item.textContent}`);
  });

  const contextArea = byTestId("pg-context-area");
  const contextMenu = byTestId("pg-context-menu");
  function openContextMenu(x, y) {
    contextMenu.hidden = false;
    // Keep it on screen
    const { width, height } = contextMenu.getBoundingClientRect();
    contextMenu.style.left = `${Math.min(x, window.innerWidth - width - 8)}px`;
    contextMenu.style.top = `${Math.min(y, window.innerHeight - height - 8)}px`;
    contextMenu.querySelector("button").focus();
  }
  function closeContextMenu() {
    contextMenu.hidden = true;
  }
  contextArea.addEventListener("contextmenu", (e) => {
    e.preventDefault();
    openContextMenu(e.clientX, e.clientY);
  });
  // The keyboard way to open a context menu
  contextArea.addEventListener("keydown", (e) => {
    if (e.key === "ContextMenu" || (e.shiftKey && e.key === "F10")) {
      e.preventDefault();
      const box = contextArea.getBoundingClientRect();
      openContextMenu(box.left + 16, box.bottom - 8);
    }
  });
  contextMenu.addEventListener("click", (e) => {
    const item = e.target.closest("[data-value]");
    if (!item) return;
    closeContextMenu();
    contextArea.focus();
    say("pg-mouse-result", `Right-click menu: ${item.textContent}`);
  });
  document.addEventListener("click", (e) => {
    if (!contextMenu.hidden && !contextMenu.contains(e.target)) closeContextMenu();
  });
  document.addEventListener("keydown", (e) => {
    if (e.key === "Escape" && !contextMenu.hidden) {
      closeContextMenu();
      contextArea.focus();
    }
  });
  window.addEventListener("scroll", closeContextMenu, { passive: true });

  // Double-click turns the name into a text box; Enter saves, Esc cancels
  const renameTarget = byTestId("pg-dblclick-target");
  function startRename() {
    const input = document.createElement("input");
    input.className = "input pg-rename";
    input.dataset.testid = "pg-dblclick-input";
    input.setAttribute("aria-label", "New name");
    input.value = renameTarget.textContent;
    renameTarget.hidden = true;
    renameTarget.after(input);
    input.select();
    let done = false;
    const finish = (save) => {
      if (done) return;
      done = true;
      const name = input.value.trim();
      if (save && name && name !== renameTarget.textContent) {
        renameTarget.textContent = name;
        say("pg-mouse-result", `Renamed to ${name}`);
      } else if (!save) {
        say("pg-mouse-result", "Rename cancelled.");
      }
      input.remove();
      renameTarget.hidden = false;
      renameTarget.focus();
    };
    input.addEventListener("keydown", (e) => {
      if (e.key === "Enter") finish(true);
      if (e.key === "Escape") finish(false);
    });
    input.addEventListener("blur", () => finish(true));
  }
  renameTarget.addEventListener("dblclick", startRename);
  renameTarget.addEventListener("keydown", (e) => {
    if (e.key === "F2" || e.key === "Enter") startRename();
  });

  // ---------- Clipboard ----------

  const copyButton = byTestId("pg-copy-button");
  copyButton.addEventListener("click", async () => {
    const text = byTestId("pg-copy-source").value;
    try {
      await navigator.clipboard.writeText(text);
      say("pg-clipboard-result", `Copied “${text}”.`);
      copyButton.dataset.state = "copied";
      copyButton.querySelector("span").textContent = "Copied";
      setTimeout(() => {
        copyButton.dataset.state = "";
        copyButton.querySelector("span").textContent = "Copy";
      }, 2000);
    } catch (error) {
      say("pg-clipboard-result", `Couldn't copy: ${error.message || "the browser said no"}.`);
    }
  });
  byTestId("pg-paste-button").addEventListener("click", async () => {
    try {
      const text = await navigator.clipboard.readText();
      byTestId("pg-paste-target").value = text;
      say("pg-clipboard-result", `Pasted “${text}” from the clipboard.`);
    } catch (error) {
      say("pg-clipboard-result", `Couldn't read the clipboard: ${error.message || "permission denied"}.`);
    }
  });
  byTestId("pg-paste-target").addEventListener("paste", (e) => {
    const text = e.clipboardData ? e.clipboardData.getData("text/plain") : "";
    say("pg-clipboard-result", `Pasted “${text}” with the keyboard.`);
  });

  // ---------- Permissions ----------

  // Shows a permission's state ("granted", "denied", "prompt") and follows changes
  async function watchPermission(name, testid) {
    const badge = byTestId(testid);
    const show = (state) => {
      badge.textContent = `Permission: ${state}`;
      badge.dataset.state = state;
    };
    if (!navigator.permissions) return show("unknown");
    try {
      const status = await navigator.permissions.query({ name });
      show(status.state);
      status.addEventListener("change", () => show(status.state));
    } catch (_) {
      show("unknown");
    }
  }
  watchPermission("geolocation", "pg-geo-permission");
  watchPermission("notifications", "pg-notify-permission");

  byTestId("pg-geo-button").addEventListener("click", () => {
    if (!navigator.geolocation) {
      say("pg-geo-result", "This browser has no geolocation.");
      return;
    }
    say("pg-geo-result", "Finding you…");
    navigator.geolocation.getCurrentPosition(
      ({ coords }) => {
        say("pg-geo-result", `Latitude ${coords.latitude.toFixed(4)}, longitude ${coords.longitude.toFixed(4)}`);
        const result = byTestId("pg-geo-result");
        result.dataset.latitude = String(coords.latitude);
        result.dataset.longitude = String(coords.longitude);
      },
      (error) => {
        const reasons = { 1: "Location permission denied.", 2: "Location unavailable.", 3: "Finding the location took too long." };
        say("pg-geo-result", reasons[error.code] || error.message);
      },
      { timeout: 10000 }
    );
  });

  byTestId("pg-notify-button").addEventListener("click", async () => {
    if (!("Notification" in window)) {
      say("pg-notify-result", "This browser has no notifications.");
      return;
    }
    const permission = Notification.permission === "default" ? await Notification.requestPermission() : Notification.permission;
    if (permission !== "granted") {
      say("pg-notify-result", "Notifications are blocked.");
      return;
    }
    new Notification("Users App", { body: "This is a test notification from the playground." });
    say("pg-notify-result", "Notification sent.");
  });
})();
