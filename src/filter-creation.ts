import type { Item } from "./types";

// Function to create filter for strings
export function createFilterOptions(
  data: Item[],
  key: string,
  HTMLElement: HTMLSelectElement,
) {
  // Gets only unique values of the given attribute "key" from the JSON
  /* 
    eg. [Markham, Markham, Markham, Richmond Hill, Richmond Hill] becomes [Markham, Richmond Hill]
  */
  const values = [
    ...new Set(data.map((item: Item) => item[key as keyof Item])),
  ];

  // Append each unique values from the JSON attribute, and append it as a child using the parent DOM element
  values.forEach((v) => {
    if (typeof v !== "string") return;
    const option = document.createElement("option");
    option.value = v;
    option.textContent = v;
    HTMLElement.appendChild(option);
  });
}

// Function to create grade filter
export function createGradeFilter(
  data: Item[],
  HTMLElement: HTMLSelectElement,
) {
  const unique = new Set(); // Creates a set object so we can store unique values

  // Loop through each item in the JSON
  data.forEach((item) => {
    if (item.grade_min != null && item.grade_max != null) {
      // check if the grade_min and max_values are not null so we dont create a filter for null values
      const gradeRange = `${item.grade_min}-${item.grade_max}`; // Put those values as a string

      // Return nothing if it already exists in the set
      if (unique.has(gradeRange)) return;

      // add the unique grade range in the set
      unique.add(gradeRange);

      // Append the options as a child using the parent DOM element
      const option = document.createElement("option");
      option.value = gradeRange;
      option.dataset.min = String(item.grade_min); // adds html attribute to options tag: <option data-min="1" data-max="5"></option>
      option.dataset.max = String(item.grade_max);
      option.textContent = gradeRange;
      HTMLElement.appendChild(option);
    }
  });
}
