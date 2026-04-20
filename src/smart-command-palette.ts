import type { Item } from "./types";
import Fuse from "fuse.js";
import { createFilterOptions, createGradeFilter } from "./filter-creation";
import {
  applyFilters,
  renderSuggestions,
  setupSuggestions,
} from "./search-filter-events";
import helpIcon from "./images/help-support.svg";
import styles from "./style.css?inline";
import { loadPrecomputedEmbeddings } from "./semantic-search";

class SmartCommandPalette extends HTMLElement {
  private bubble!: HTMLElement;
  private palette!: HTMLElement;
  private assistButton!: HTMLElement;
  private closeBtn!: HTMLElement;
  private paletteContent!: HTMLElement;
  // private resultsContainer!: HTMLElement;
  private stopScrollHandler?: (e: WheelEvent | TouchEvent) => void;
  private _lastTouchY: number = 0;
  private searchBar!: HTMLInputElement;
  private searchButton!: HTMLButtonElement;
  private cityFilter!: HTMLSelectElement;
  private locationFilter!: HTMLSelectElement;
  private gradeFilter!: HTMLSelectElement;

  data: Item[] = [];
  fuse!: Fuse<Item>;

  constructor() {
    super();
    this.attachShadow({ mode: "open" });
  }

  async loadData() {
    try {
      // will soon be an api call to the database, right now its stored locally at /public/search-index.json
      const res = await fetch("data.json");
      const data: Item[] = await res.json();
      return data;
    } catch (error) {
      console.log(error);
      return [];
    }
  }

  async loadDataInit() {
    this.data = await this.loadData();
    // console.log(this.data);

    await loadPrecomputedEmbeddings();

    // fuse object
    this.fuse = new Fuse<Item>(this.data, {
      keys: ["title", "description", "tags"],
      includeScore: true,
      threshold: 0.3,
    });
    // this.addKeyBoardShortcuts()
    await this.createFilters();
    await this.addFilterEvents();
    await setupSuggestions(this.fuse, this.data);
  }

  connectedCallback() {
    this.render();
    this.loadDataInit(); // Fetch JSON data
    this.cachePaletteElements();
    this.cacheSearchElements(); // Get the search elements in shadow DOM
    this.cacheFilters(); // Get filters in shadow DOM
    this.setupBubbleBehaviour();
    this.setupPaletteControls();
    this.addKeyBoardShortcuts();
  }

  cachePaletteElements() {
    this.palette = this.shadowRoot!.querySelector(
      "#command-palette",
    ) as HTMLElement;
    this.assistButton = this.shadowRoot!.querySelector(
      "#assistant-btn",
    ) as HTMLElement;
    this.closeBtn = this.shadowRoot!.querySelector("#close-btn") as HTMLElement;
    this.bubble = this.shadowRoot!.querySelector(
      "#assistant-bubble",
    ) as HTMLElement;
    // this.resultsContainer = this.shadowRoot!.querySelector(
    //   ".results",
    // ) as HTMLElement;
    this.paletteContent = this.shadowRoot!.querySelector(
      ".center.palette",
    ) as HTMLElement;
  }

  private cacheSearchElements() {
    this.searchBar = this.shadowRoot!.getElementById(
      "command-input",
    ) as HTMLInputElement;
    this.searchButton = this.shadowRoot!.getElementById(
      "search-btn",
    ) as HTMLButtonElement;
  }

  private cacheFilters() {
    this.cityFilter = this.shadowRoot!.getElementById(
      "cityFilter",
    ) as HTMLSelectElement;

    this.locationFilter = this.shadowRoot!.getElementById(
      "locationFilter",
    ) as HTMLSelectElement;

    this.gradeFilter = this.shadowRoot!.getElementById(
      "gradeFilter",
    ) as HTMLSelectElement;
  }

  setupBubbleBehaviour() {
    if (!this.bubble) return;

    const showBubble = () => {
      this.bubble.style.opacity = "1";
      this.bubble.style.transform = "translateY(0)";

      setTimeout(() => {
        this.bubble.style.opacity = "0";
        this.bubble.style.transform = "translateY(6px)";
      }, 5000);
    };

    let idleTimeout: number;

    const resetIdleTimer = () => {
      clearTimeout(idleTimeout);
      idleTimeout = window.setTimeout(showBubble, 10000);
    };

    // detect user activity
    ["mousemove", "keydown", "scroll", "click"].forEach((event) =>
      window.addEventListener(event, resetIdleTimer),
    );

    // start timer initially
    resetIdleTimer();
  }

  // palette open/close logic
  setupPaletteControls() {
    if (!this.palette || !this.assistButton || !this.closeBtn) return;

    const getScrollableContainer = () => {
      const wixContainer = document.querySelector("#SITE_CONTAINER"); // wix container that stores all the html
      if (wixContainer) return wixContainer as HTMLElement;

      return document.scrollingElement as HTMLElement; // local scrolling
    };

    const toggleCommandPalette = () => {
      if (this.palette.classList.contains("hidden")) {
        openPalette();
      } else {
        closeCommandPalette();
      }
    };

    const openPalette = () => {
      this.palette.classList.remove("hidden");
      this.assistButton.classList.add("hidden");
      this.bubble?.classList.add("hidden");

      const scrollContainer = getScrollableContainer();
      scrollContainer.style.overflow = "hidden";
      this.paletteContent.addEventListener(
        "touchstart",
        (e: TouchEvent) => {
          this._lastTouchY = e.touches[0].clientY;
        },
        { passive: true },
      );

      this.stopScrollHandler = (e: WheelEvent | TouchEvent) => {
        const el = this.paletteContent;
        if (!el) return;

        const isScrollable = el.scrollHeight > el.clientHeight;
        const atTop = el.scrollTop <= 0;
        const atBottom = el.scrollHeight - el.scrollTop <= el.clientHeight + 1;

        if (!isScrollable) {
          e.preventDefault(); // block page scroll if nothing to scroll
          return;
        }

        // Ddesktop
        if (e instanceof WheelEvent) {
          if ((atTop && e.deltaY < 0) || (atBottom && e.deltaY > 0)) {
            e.preventDefault(); // stop scroll chaining to Wix page
          }
        }

        // mobile
        if (e instanceof TouchEvent) {
          const touch = e.touches[0];
          const currentY = touch.clientY;

          const deltaY = this._lastTouchY - currentY;
          this._lastTouchY = currentY;

          if ((atTop && deltaY < 0) || (atBottom && deltaY > 0)) {
            e.preventDefault(); // only block at edges
          }
        }
      };

      this.paletteContent.addEventListener(
        "wheel",
        this.stopScrollHandler as EventListener,
        { passive: false },
      );

      this.paletteContent.addEventListener(
        "touchmove",
        this.stopScrollHandler as EventListener,
        { passive: false },
      );
    };

    const closeCommandPalette = () => {
      this.palette.classList.add("hidden");
      this.assistButton.classList.remove("hidden");
      this.bubble?.classList.toggle("hidden");
      this._lastTouchY = 0;

      const scrollContainer = getScrollableContainer();
      scrollContainer.style.overflow = "";

      // remove from CORRECT element
      if (this.stopScrollHandler && this.paletteContent) {
        this.paletteContent.removeEventListener(
          "wheel",
          this.stopScrollHandler as EventListener,
        );

        this.paletteContent.removeEventListener(
          "touchmove",
          this.stopScrollHandler as EventListener,
        );
      }
    };

    this.assistButton.addEventListener("click", toggleCommandPalette);
    this.closeBtn.addEventListener("click", closeCommandPalette);

    // close on ESC key
    window.addEventListener("keydown", (e) => {
      if (e.key === "Escape") {
        closeCommandPalette();
      }
    });
  }

  // Shortcut: ⌘K / Ctrl+K
  addKeyBoardShortcuts() {
    if (!this.palette) return;

    window.addEventListener("keydown", (e) => {
      // detect ⌘+K on Mac or Ctrl+K on Windows/Linux
      const isMac = navigator.platform.toUpperCase().indexOf("MAC") >= 0;
      const isShortcutPressed =
        (isMac && e.metaKey && e.key.toLowerCase() === "k") ||
        (!isMac && e.ctrlKey && e.key.toLowerCase() === "k");

      if (isShortcutPressed) {
        e.preventDefault(); // prevent browser default behavior
        this.palette.classList.toggle("hidden"); // toggle visibility
        this.assistButton.classList.toggle("hidden");
        this.bubble.classList.toggle("hidden");
        const input = this.shadowRoot!.querySelector(
          "#command-input",
        ) as HTMLInputElement;
        if (input && !this.palette.classList.contains("hidden")) {
          input.focus(); // focus input when palette opens
        }
      }
    });
  }

  private createFilters() {
    createFilterOptions(this.data, "city", this.cityFilter);
    createFilterOptions(this.data, "location", this.locationFilter);
    createGradeFilter(this.data, this.gradeFilter);
  }

  private addFilterEvents() {
    // update when enter is pressed
    this.searchBar.addEventListener("keydown", async (event) => {
      if (event.key === "Enter") {
        event.preventDefault();
        await applyFilters(this.fuse, this.data);
        this.searchBar.blur();
      }
    });

    this.searchBar.addEventListener("input", async () => {
      await renderSuggestions(this.fuse, this.data);
    });

    this.searchButton.addEventListener("click", async () => {
      await applyFilters(this.fuse, this.data);
    });

    this.cityFilter.addEventListener("change", async () => {
      await applyFilters(this.fuse, this.data);
      await renderSuggestions(this.fuse, this.data);
    });

    this.locationFilter.addEventListener("change", async () => {
      await applyFilters(this.fuse, this.data);
      await renderSuggestions(this.fuse, this.data);
    });

    this.gradeFilter.addEventListener("change", async () => {
      await applyFilters(this.fuse, this.data);
      await renderSuggestions(this.fuse, this.data);
    });

    const closeOthers = (current: HTMLElement) => {
      if (current !== this.cityFilter) this.cityFilter.blur();
      if (current !== this.locationFilter) this.locationFilter.blur();
      if (current !== this.gradeFilter) this.gradeFilter.blur();
    };
    this.cityFilter.addEventListener("touchstart", () =>
      closeOthers(this.cityFilter),
    );
    this.locationFilter.addEventListener("touchstart", () =>
      closeOthers(this.locationFilter),
    );
    this.gradeFilter.addEventListener("touchstart", () =>
      closeOthers(this.gradeFilter),
    );
  }
  private render() {
    this.shadowRoot!.innerHTML = `
      <style>
        ${styles}
      </style>

      <button id="assistant-btn" aria-label="Open Command Palette">
      <img
        src="${helpIcon}"
        alt="Click Me Icon Placeholder"
        draggable="false"
      />
    </button>
    <div id="assistant-bubble">To Open Smart Command Palette: ⌘K / Ctrl+K</div>

  <div id="mobile-suggestions-overlay" class="hidden">
    <div id="mobile-suggestions-header">
      <input
        id="mobile-command-input"
        type="text"
        placeholder="Search programs, pages, or actions ..."
      />
      <button id="mobile-close-suggestions">X</button>
    </div>
    <div id="mobile-suggestions-list" role="listbox"></div>
  </div>

    <div id="command-palette" class="hidden">
      <div id="backdrop"></div>  

    
      <div class="center palette">
        <button id="close-btn" aria-label="Close">X</button>
        <h1 id="palette-title">U+ Quick Search</h1>
        <div id="search-container">
          <div id="search-wrap">
            <span class="icon" aria-hidden="true">🔍</span>
            <input
              id="command-input"
              type="text"
              placeholder="Search programs, pages, or actions ..."
            />
          </div>
          <button id="search-btn">Search</button>
          <div id="suggestions-container" role="listbox">

          </div>
        </div>
        <div id="filters-container">
          <span class="filter-text">Filters:</span>
          <select id="cityFilter">
            <option value="">All Cities</option>
          </select>
          <select id="locationFilter">
            <option value="">All Locations</option>
          </select>
          <select id="gradeFilter">
            <option value="">All Grades</option>
          </select>
        </div>
        <div class="results-counter"></div>
        <div id="results-container">
          <div class="results"></div>
        </div>
      </div>
    </div>

    `;
  }
}

customElements.define("smart-command-palette", SmartCommandPalette);
