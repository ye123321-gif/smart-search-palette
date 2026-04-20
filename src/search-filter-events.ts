import type { Item } from "./types";
import Fuse from "fuse.js";
import { searchSemantic } from "./semantic-search";

function clearSuggestions() {
  const smartCommandPalette = document.querySelector(
    "smart-command-palette",
  ) as HTMLElement;

  const shadow = smartCommandPalette.shadowRoot!;
  const suggestionsContainer = shadow.getElementById(
    "suggestions-container",
  ) as HTMLDivElement;

  suggestionsContainer.innerHTML = "";
  suggestionsContainer.style.display = "none";
  suggestionsContainer.classList.remove("active");
}

// get filtered results so the suggestions and apply filters can adapt to it
async function getFilteredResults(
  fuse: Fuse<Item>,
  data: Item[],
  shadow: ShadowRoot,
): Promise<Item[]> {
  const input = shadow.getElementById("command-input") as HTMLInputElement;
  const cityFilter = shadow.getElementById("cityFilter") as HTMLSelectElement;
  const locationFilter = shadow.getElementById(
    "locationFilter",
  ) as HTMLSelectElement;
  const gradeFilter = shadow.getElementById("gradeFilter") as HTMLSelectElement;

  const query = input.value.trim();

  let fuseResults = query ? fuse.search(query).map((r) => r.item) : data;
  console.log("fuseResults", fuseResults);

  const semanticResults = query ? await searchSemantic(query, data, undefined, 0.2) : [];

  console.log("semanticResults: ", semanticResults)

  // merge + dedupe, keeping Fuse results first
  const seen = new Set<string>();
  let results = [...fuseResults, ...semanticResults].filter((item) => {
    if (seen.has(item.id)) return false;
    seen.add(item.id);
    return true;
  });

  // City filter
  if (cityFilter.value && cityFilter.value !== "All Cities") {
    results = results.filter((item) => item.city === cityFilter.value);
  }

  // Location filter
  if (locationFilter.value && locationFilter.value !== "All Locations") {
    results = results.filter((item) => item.location === locationFilter.value);
  }

  // Grade filter
  if (gradeFilter.value) {
    const selectedOption = gradeFilter.selectedOptions[0];
    const min = Number(selectedOption.dataset.min);
    const max = Number(selectedOption.dataset.max);

    results = results.filter(
      (item) => item.grade_min === min && item.grade_max === max,
    );
  }

  return results;
}

// setup event listeners for the suggestions
export function setupSuggestions(fuse: Fuse<Item>, data: Item[]) {
  function updateHighlight(items: HTMLElement[]) {
    items.forEach((item, idx) => {
      if (idx === highlightedIndex) {
        item.classList.add("highlighted");
        item.scrollIntoView({ block: "nearest" }); // make sure it’s visible
      } else {
        item.classList.remove("highlighted");
      }
    });
  }

  const smartCommandPalette = document.querySelector(
    "smart-command-palette",
  ) as HTMLElement;

  const shadow = smartCommandPalette.shadowRoot!;
  const suggestionsContainer = shadow.getElementById(
    "suggestions-container",
  ) as HTMLDivElement;

  const input = shadow.getElementById("command-input") as HTMLInputElement;

  let highlightedIndex = -1; // -1 means none selected
  input.addEventListener("keydown", async (e) => {
    const suggestionItems = Array.from(
      suggestionsContainer.querySelectorAll(".suggestion-item"),
    ) as HTMLElement[];

    if (e.key === "ArrowDown") {
      e.preventDefault();
      // Move down
      highlightedIndex = (highlightedIndex + 1) % suggestionItems.length;
      updateHighlight(suggestionItems);
    }

    if (e.key === "ArrowUp") {
      e.preventDefault();
      // Move up
      highlightedIndex =
        (highlightedIndex - 1 + suggestionItems.length) %
        suggestionItems.length;
      updateHighlight(suggestionItems);
    }

    if (e.key === "Enter") {
      e.preventDefault();
      if (highlightedIndex >= 0 && suggestionItems[highlightedIndex]) {
        const selected = suggestionItems[highlightedIndex];
        input.value = selected.dataset.text!;
        await applyFilters(fuse, data);
        clearSuggestions();
        highlightedIndex = -1;
      } else {
        // If no suggestion highlighted, just apply filters
        await applyFilters(fuse, data);
        clearSuggestions();
      }
    }
  });
  let ignoreNextClick = false;

  input.addEventListener("focus", async () => {
    ignoreNextClick = true; // mark that the first click when focusing on the search input is ignored

    const query = input.value.trim();
    // rerender the suggestions if theres a query
    if (query.length > 0) {
      await renderSuggestions(fuse, data);
    }
  });

  // click on suggestion to display results and on the search bar
  suggestionsContainer.addEventListener("click", async (e) => {
    const clicked = (e.target as HTMLElement).closest(
      ".suggestion-item",
    ) as HTMLElement;
    if (!clicked) return;

    // Set input value
    input.value = clicked.dataset.text!;

    // apply filter
    await applyFilters(fuse, data);

    // hide suggestions after updating results
    clearSuggestions();
  });

  const searchButton = shadow.getElementById("search-btn") as HTMLButtonElement;

  // Search button click
  searchButton.addEventListener("click", async () => {
    await applyFilters(fuse, data);

    suggestionsContainer.innerHTML = "";
    suggestionsContainer.style.display = "none";
    suggestionsContainer.classList.remove("active");
  });

  // clear suggestion container when pressing enter
  input.addEventListener("keydown", async (e) => {
    if (e.key === "Enter") {
      e.preventDefault();

      await applyFilters(fuse, data);

      suggestionsContainer.innerHTML = "";
      suggestionsContainer.style.display = "none";
      suggestionsContainer.classList.remove("active");
    }
  });

  document.addEventListener("click", (e) => {
    const target = e.target as HTMLElement;

    if (ignoreNextClick) {
      ignoreNextClick = false; // reset the first click and do nothing when clicking
      return;
    }

    // clear if click is not on input or suggestion
    if (!target.closest(".suggestion-item") && target !== input) {
      highlightedIndex = -1;
      clearSuggestions();
    }
  });

  const paletteCard = shadow.querySelector(".center.palette") as HTMLElement;
  const resultsContainer = shadow.querySelector(".results");
  if (paletteCard && suggestionsContainer && input && resultsContainer) {
    let accumulatedScroll = 0;

    const onScroll = (event: Event) => {
      // always hide keyboard
      input.blur();

      // only hide suggestions if there are results
      const hasResults = Array.from(resultsContainer.children).some(
        (child) => (child as HTMLElement).offsetParent !== null,
      );
      if (!hasResults) return;

      // dynamically get current suggestion count
      const suggestionCount = suggestionsContainer.children.length;
      if (suggestionCount === 0) return;

      const scrollThreshold = suggestionCount * 4;

      // only count downward scroll
      if (event instanceof WheelEvent) {
        if (event.deltaY > 0) accumulatedScroll += event.deltaY;
      } else if (event instanceof TouchEvent) {
        accumulatedScroll += 5; // approximate per touchmove down
      }

      // hide suggestions if threshold reached
      if (accumulatedScroll >= scrollThreshold) {
        suggestionsContainer.innerHTML = "";
        suggestionsContainer.style.display = "none";
        suggestionsContainer.classList.remove("active");
        accumulatedScroll = 0;
      }
    };

    paletteCard.addEventListener("scroll", onScroll);
    paletteCard.addEventListener("wheel", onScroll);
    paletteCard.addEventListener("touchmove", onScroll, { passive: true });
  }

  const mobileOverlay = shadow.getElementById(
    "mobile-suggestions-overlay",
  ) as HTMLElement;
  const mobileInput = shadow.getElementById(
    "mobile-command-input",
  ) as HTMLInputElement;
  const mobileList = shadow.getElementById(
    "mobile-suggestions-list",
  ) as HTMLDivElement;
  const mobileClose = shadow.getElementById(
    "mobile-close-suggestions",
  ) as HTMLButtonElement;

  // show overlay when mobile input is focused
  let ignoreNextMobileFocus = false;

  // close button
  mobileClose.addEventListener("click", (e) => {
    e.stopPropagation();
    mobileOverlay.classList.add("hidden");
    ignoreNextMobileFocus = true;
    input.blur();
  });

  // function to open overlay
  async function openMobileOverlay() {
    if (window.innerWidth > 600) return;

    mobileOverlay.classList.remove("hidden");
    mobileInput.value = input.value || "";
    mobileInput.focus();
    await renderMobileSuggestions();
  }

  mobileInput.addEventListener("keydown", async (e) => {
    if (e.key === "Enter") {
      e.preventDefault();

      const query = mobileInput.value.trim();
      if (!query) return;

      // sync main input
      input.value = query;

      // run search
      await applyFilters(fuse, data);

      // close overlay
      mobileOverlay.classList.add("hidden");

      // remove keyboard
      setTimeout(() => {
        mobileInput.blur();
      }, 50);
    }
  });
  // focus event
  input.addEventListener("focus", async () => {
    if (ignoreNextMobileFocus) {
      ignoreNextMobileFocus = false;
      return;
    }
    await openMobileOverlay();
  });

  // click event (important for mobile)
  input.addEventListener("click", async () => {
    if (mobileOverlay.classList.contains("hidden")) {
      await openMobileOverlay();
    }
  });

  // Sync typing in overlay
  mobileInput.addEventListener("input", async () => {
    // Sync back to main input
    input.value = mobileInput.value;

    // Render filtered suggestions immediately
    await renderMobileSuggestions();
  });

  // Render suggestions in mobile overlay
  async function renderMobileSuggestions() {
    const query = mobileInput.value.trim().toLowerCase();
    const results = (await getFilteredResults(fuse, data, shadow)).slice(0, 10);

    // if (!query || results.length === 0) {
    //   mobileList.innerHTML = "";
    //   return;
    // }

    mobileList.innerHTML = results
      .map((item) => {
        const inTitle = item.title.toLowerCase().includes(query);
        const inDescription = item.description.toLowerCase().includes(query);

        const icon = `
                <span class="icon">
                  <svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" width="16" height="16">
                    <path d="M11 4a7 7 0 105.291 11.708l4.146 4.147 1.415-1.415-4.147-4.146A7 7 0 
                    0011 4zm0 2a5 5 0 110 10 5 5 0 010-10z"/>
                  </svg>
                </span>
              `;

        if (inTitle && inDescription) {
          return `
            <div role="option" class="suggestion-item" data-text="${item.title}">
               ${icon}
              <span class="suggestion-text">${item.title}</span>
            </div>
            <div role="option" class="suggestion-item" data-text="${item.description}">
              ${icon}   
              <span class="suggestion-text">${item.description}</span>
            </div>
        `;
        }

        if (inTitle) {
          return `
          <div role="option" class="suggestion-item" data-text="${item.title}">
             ${icon}
              <span class="suggestion-text">${item.title}</span>
          </div>
        `;
        }

        if (inDescription) {
          return `
          <div role="option" class="suggestion-item" data-text="${item.description}">
             ${icon} 
             <span class="suggestion-text">${item.description}</span>
          </div>
        `;
        }

        return "";
      })
      .join("");

    // click a suggestion
    Array.from(mobileList.querySelectorAll(".suggestion-item")).forEach((el) =>
      el.addEventListener("click", async () => {
        input.value = (el as HTMLElement).dataset.text!;
        mobileInput.value = input.value;
        await applyFilters(fuse, data);
        mobileOverlay.classList.add("hidden");
      }),
    );
  }
}

export async function renderSuggestions(fuse: Fuse<Item>, data: Item[]) {
  const smartCommandPalette = document.querySelector(
    "smart-command-palette",
  ) as HTMLElement;

  const shadow = smartCommandPalette.shadowRoot!;
  const suggestionsContainer = shadow.getElementById(
    "suggestions-container",
  ) as HTMLDivElement;

  const input = shadow.getElementById("command-input") as HTMLInputElement;

  const query = input.value.trim().toLowerCase();

  // searchquery empty, clear results
  if (!query) {
    clearSuggestions();
    return;
  }

  // only get first 5 json objects for results
  const results = (await getFilteredResults(fuse, data, shadow)).slice(0, 5);

  // clear suggestions if there are no results
  if (results.length === 0) {
    clearSuggestions();
    return;
  }

  if (window.innerWidth > 600) {
    suggestionsContainer.style.display = "block";
    suggestionsContainer.classList.add("active");
  } else {
    suggestionsContainer.style.display = "none";
    suggestionsContainer.classList.remove("active");
  }

  const icon = `
                <span class="icon">
                  <svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" width="16" height="16">
                    <path d="M11 4a7 7 0 105.291 11.708l4.146 4.147 1.415-1.415-4.147-4.146A7 7 0 
                    0011 4zm0 2a5 5 0 110 10 5 5 0 010-10z"/>
                  </svg>
                </span>
              `;

  suggestionsContainer.innerHTML = results
    .map((item) => {
      const inTitle = item.title.toLowerCase().includes(query);
      const inDescription = item.description.toLowerCase().includes(query);

      if (inTitle && inDescription) {
        return `
            <div role="option" class="suggestion-item" data-text="${item.title}">
               ${icon}
              <span class="suggestion-text">${item.title}</span>
            </div>
            <div role="option" class="suggestion-item" data-text="${item.description}">
              ${icon}   
              <span class="suggestion-text">${item.description}</span>
            </div>
        `;
      }

      if (inTitle) {
        return `
          <div role="option" class="suggestion-item" data-text="${item.title}">
             ${icon}
              <span class="suggestion-text">${item.title}</span>
          </div>
        `;
      }

      if (inDescription) {
        return `
          <div role="option" class="suggestion-item" data-text="${item.description}">
             ${icon} 
             <span class="suggestion-text">${item.description}</span>
          </div>
        `;
      }

      return "";
    })
    .join("");
}

export async function applyFilters(fuse: Fuse<Item>, data: Item[]) {
  const smart_command_palette = document.querySelector(
    "smart-command-palette",
  ) as HTMLElement;

  const shadow = smart_command_palette.shadowRoot!;

  const resultsContainer = shadow.querySelector(".results") as HTMLDivElement;
  const resultCounter = shadow.querySelector(
    ".results-counter",
  ) as HTMLDivElement;

  // get filtered results
  const results = await getFilteredResults(fuse, data, shadow);

  resultCounter.innerHTML = `<h4>Results: ${results.length}</h4>`;

  if (results.length === 0) {
    resultsContainer.innerHTML = `<p>No results found.</p>`;
  } else {
    resultsContainer.innerHTML = results
      .map(
        (item) => `
          <div class="results-card">
            <h3>  
              <a href="${item.url}" target="_blank">
                ${item.title}
              <span class="badge">
                ${item.type.charAt(0).toUpperCase() + item.type.slice(1)}
              </span>
              </a>
            </h3>
            <p>
              ${item.description} 
              <a href="${item.url}" target="_blank">Read More</a>
            </p>
          </div>
        `,
      )
      .join("");
  }
}
