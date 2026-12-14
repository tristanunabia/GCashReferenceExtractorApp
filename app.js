const imageInput = document.querySelector("#image-input");
const dropZone = document.querySelector("#drop-zone");
const previewWrap = document.querySelector("#preview-wrap");
const singlePreview = document.querySelector("#single-preview");
const batchPreview = document.querySelector("#batch-preview");
const imagePreview = document.querySelector("#image-preview");
const fileName = document.querySelector("#file-name");
const batchFileCount = document.querySelector("#batch-file-count");
const selectedFileList = document.querySelector("#selected-file-list");
const removeFilesButton = document.querySelector("#remove-image");
const readButton = document.querySelector("#read-button");
const readButtonLabel = document.querySelector("#read-button-label");
const emptyState = document.querySelector("#empty-state");
const progressState = document.querySelector("#progress-state");
const progressMessage = document.querySelector("#progress-message");
const progressPercent = document.querySelector("#progress-percent");
const progressBar = document.querySelector("#progress-bar");
const errorState = document.querySelector("#error-state");
const fields = document.querySelector("#fields");
const batchResultsPanel = document.querySelector("#batch-results");
const batchSummary = document.querySelector("#batch-summary");
const batchTableBody = document.querySelector("#batch-table-body");
const batchCopyFeedback = document.querySelector("#batch-copy-feedback");
const reviewNote = document.querySelector("#review-note");
const ocrText = document.querySelector("#ocr-text");
const copyFeedback = document.querySelector("#copy-feedback");
const resultInputs = {
  reference: document.querySelector("#reference-result"),
  date: document.querySelector("#date-result"),
  time: document.querySelector("#time-result")
};

const supportedImageTypes = new Set(["image/png", "image/jpeg", "image/webp", "image/bmp"]);
let selectedFiles = [];
let previewUrl = null;
let workerPromise = null;
let workerInstance = null;
let activeFiles = [];
let activeFileIndex = 0;
let batchResults = [];
let isProcessing = false;

function setSelectedFiles(files) {
  if (isProcessing) return;
  const imageFiles = files.filter((file) => supportedImageTypes.has(file.type));
  const rejectedCount = files.length - imageFiles.length;
  if (!imageFiles.length) {
    showError("Choose PNG, JPG, WEBP, or BMP image files.");
    return;
  }

  clearError();
  selectedFiles = imageFiles;
  batchResults = [];
  if (previewUrl) URL.revokeObjectURL(previewUrl);
  previewUrl = null;

  const isBatch = selectedFiles.length > 1;
  previewWrap.hidden = false;
  singlePreview.hidden = isBatch;
  batchPreview.hidden = !isBatch;
  removeFilesButton.hidden = false;
  if (isBatch) {
    imagePreview.removeAttribute("src");
    batchFileCount.textContent = `${selectedFiles.length} screenshots selected`;
    selectedFileList.replaceChildren();
    selectedFiles.forEach((file) => {
      const item = document.createElement("li");
      item.textContent = file.name || "Receipt screenshot";
      selectedFileList.append(item);
    });
  } else {
    previewUrl = URL.createObjectURL(selectedFiles[0]);
    imagePreview.src = previewUrl;
    fileName.textContent = selectedFiles[0].name || "Receipt screenshot";
  }

  readButton.disabled = false;
  readButtonLabel.textContent = isBatch ? `Read ${selectedFiles.length} screenshots` : "Read screenshot";
  progressState.hidden = true;
  fields.hidden = true;
  batchResultsPanel.hidden = true;
  reviewNote.hidden = true;
  emptyState.hidden = false;
  copyFeedback.textContent = "";
  batchCopyFeedback.textContent = "";
  if (rejectedCount) {
    showError(`${rejectedCount} unsupported file${rejectedCount === 1 ? " was" : "s were"} skipped. Choose PNG, JPG, WEBP, or BMP images.`);
  }
}

function resetSelection() {
  selectedFiles = [];
  batchResults = [];
  imageInput.value = "";
  if (previewUrl) URL.revokeObjectURL(previewUrl);
  previewUrl = null;
  imagePreview.removeAttribute("src");
  previewWrap.hidden = true;
  singlePreview.hidden = false;
  batchPreview.hidden = true;
  removeFilesButton.hidden = true;
  readButton.disabled = true;
  readButtonLabel.textContent = "Read screenshot";
  progressState.hidden = true;
  fields.hidden = true;
  batchResultsPanel.hidden = true;
  reviewNote.hidden = true;
  emptyState.hidden = false;
  clearError();
}

function showError(message) {
  errorState.textContent = message;
  errorState.hidden = false;
}

function clearError() {
  errorState.textContent = "";
  errorState.hidden = true;
}

function setProgress(message, percent) {
  progressMessage.textContent = message;
  const boundedPercent = Math.max(0, Math.min(100, Math.round(percent)));
  progressPercent.textContent = `${boundedPercent}%`;
  progressBar.style.width = `${boundedPercent}%`;
}

function getWorker() {
  if (!window.Tesseract) {
    throw new Error("The text reader could not be loaded. Check your internet connection and reload the page.");
  }
  if (!workerPromise) {
    workerPromise = window.Tesseract.createWorker("eng", 1, {
      logger: (event) => {
        const fileCount = activeFiles.length || 1;
        const name = activeFiles[activeFileIndex]?.name || "";
        let label = "Preparing the reader…";
        let fileProgress = 0.05;

        if (event.status === "recognizing text") {
          label = "Reading screenshot…";
          fileProgress = 0.2 + event.progress * 0.75;
        } else if (event.status === "loading language traineddata") {
          label = "Preparing language data…";
          fileProgress = event.progress * 0.15;
        } else if (event.status === "loading tesseract core") {
          fileProgress = 0.05;
        } else if (event.status === "initializing tesseract") {
          label = "Starting the reader…";
          fileProgress = 0.15;
        }

        const itemLabel = fileCount > 1
          ? `${label} (${activeFileIndex + 1} of ${fileCount}: ${name})`
          : label;
        setProgress(itemLabel, ((activeFileIndex + fileProgress) / fileCount) * 100);
      }
    }).then((worker) => {
      workerInstance = worker;
      return worker;
    }).catch((error) => {
      workerPromise = null;
      throw error;
    });
  }
  return workerPromise;
}

function extractReference(text) {
  const lines = text.split(/\r?\n/).map((line) => line.trim()).filter(Boolean);
  const label = /(?:reference|ref)\s*(?:number|no\.?|#)?/i;
  const candidate = /[A-Z0-9][A-Z0-9-]{7,}/gi;

  for (let index = 0; index < lines.length; index += 1) {
    if (!label.test(lines[index])) continue;
    const sameLineValue = lines[index].replace(label, " ");
    const nearby = `${sameLineValue} ${lines[index + 1] || ""}`;
    const matches = nearby.match(candidate);
    if (matches && matches.length) return matches[0].replace(/-+$/, "");
  }

  return "";
}

function extractDate(text) {
  const monthNames = "Jan(?:uary)?|Feb(?:ruary)?|Mar(?:ch)?|Apr(?:il)?|May|Jun(?:e)?|Jul(?:y)?|Aug(?:ust)?|Sep(?:tember)?|Oct(?:ober)?|Nov(?:ember)?|Dec(?:ember)?";
  const monthDate = new RegExp(`\\b(?:${monthNames})\\s+\\d{1,2}(?:st|nd|rd|th)?[,]?\\s+\\d{4}\\b`, "i");
  const dayMonthDate = new RegExp(`\\b\\d{1,2}\\s+(?:${monthNames})[,]?\\s+\\d{4}\\b`, "i");
  const numericDate = /\b(?:\d{1,2}[/-]\d{1,2}[/-]\d{2,4}|\d{4}[/-]\d{1,2}[/-]\d{1,2})\b/;
  const match = text.match(monthDate) || text.match(dayMonthDate) || text.match(numericDate);
  return match ? match[0].replace(/\s+/g, " ").trim() : "";
}

function extractTime(text) {
  const match = text.match(/\b(?:0?[1-9]|1[0-2]|[01]?\d|2[0-3]):[0-5]\d(?::[0-5]\d)?\s*(?:a\.?\s*m\.?|p\.?\s*m\.?)?\b/i);
  if (!match) return "";
  return match[0].replace(/\s+/g, " ").replace(/a\.?\s*m\.?/i, "AM").replace(/p\.?\s*m\.?/i, "PM").trim();
}

function setSingleResult(text) {
  resultInputs.reference.value = extractReference(text);
  resultInputs.date.value = extractDate(text);
  resultInputs.time.value = extractTime(text);
  ocrText.textContent = text.trim() || "No readable text was detected.";
  fields.hidden = false;
  reviewNote.hidden = false;
  emptyState.hidden = true;
}

function renderBatchResults() {
  batchTableBody.replaceChildren();
  batchResults.forEach((result, index) => {
    const row = document.createElement("tr");
    const fileCell = document.createElement("td");
    fileCell.className = "table-file-name";
    fileCell.textContent = result.name;
    fileCell.title = result.name;
    row.append(fileCell);

    ["reference", "date", "time"].forEach((field) => {
      const cell = document.createElement("td");
      const input = document.createElement("input");
      input.className = "table-edit";
      input.type = "text";
      input.value = result[field];
      input.dataset.batchIndex = String(index);
      input.dataset.batchField = field;
      input.setAttribute("aria-label", `${field} for ${result.name}`);
      cell.append(input);
      row.append(cell);
    });

    const statusCell = document.createElement("td");
    statusCell.className = result.error ? "table-status table-status-error" : "table-status";
    statusCell.textContent = result.error || "Read";
    row.append(statusCell);
    batchTableBody.append(row);
  });

  const failedCount = batchResults.filter((result) => result.error).length;
  batchSummary.textContent = failedCount
    ? `${batchResults.length - failedCount} of ${batchResults.length} screenshots read. Review the rows marked with an error.`
    : `${batchResults.length} screenshots read. Check the extracted details before copying.`;
  batchResultsPanel.hidden = false;
  reviewNote.hidden = false;
  emptyState.hidden = true;
}

async function readScreenshot() {
  if (!selectedFiles.length) return;

  const filesToRead = [...selectedFiles];
  const isBatch = filesToRead.length > 1;
  isProcessing = true;
  readButton.disabled = true;
  removeFilesButton.disabled = true;
  imageInput.disabled = true;
  dropZone.classList.add("is-disabled");
  clearError();
  fields.hidden = true;
  batchResultsPanel.hidden = true;
  emptyState.hidden = true;
  reviewNote.hidden = true;
  progressState.hidden = false;
  activeFiles = filesToRead;
  batchResults = [];

  try {
    for (let index = 0; index < filesToRead.length; index += 1) {
      activeFileIndex = index;
      const file = filesToRead[index];
      setProgress(
        isBatch ? `Preparing ${index + 1} of ${filesToRead.length}: ${file.name}` : "Preparing the reader…",
        (index / filesToRead.length) * 100
      );
      try {
        const worker = await getWorker();
        const result = await worker.recognize(file);
        const text = result.data.text || "";
        if (!isBatch) {
          setSingleResult(text);
        } else {
          batchResults.push({
            name: file.name || `Screenshot ${index + 1}`,
            reference: extractReference(text),
            date: extractDate(text),
            time: extractTime(text),
            error: ""
          });
        }
      } catch (error) {
        const message = error instanceof Error ? error.message : "Could not read this image.";
        if (!isBatch) {
          showError(message);
        } else {
          batchResults.push({
            name: file.name || `Screenshot ${index + 1}`,
            reference: "",
            date: "",
            time: "",
            error: message
          });
        }
      }
    }

    if (isBatch) renderBatchResults();
    else if (!errorState.hidden) emptyState.hidden = true;
    progressState.hidden = true;
  } finally {
    activeFiles = [];
    isProcessing = false;
    readButton.disabled = !selectedFiles.length;
    removeFilesButton.disabled = false;
    imageInput.disabled = false;
    dropZone.classList.remove("is-disabled");
  }
}

async function copyText(text, feedbackElement) {
  if (!text) {
    feedbackElement.textContent = "There is no value to copy.";
    return;
  }
  try {
    await navigator.clipboard.writeText(text);
    feedbackElement.textContent = "Copied to clipboard.";
  } catch (error) {
    feedbackElement.textContent = "Clipboard access is unavailable in this browser.";
  }
}

imageInput.addEventListener("change", (event) => {
  setSelectedFiles(Array.from(event.target.files));
});

readButton.addEventListener("click", readScreenshot);
removeFilesButton.addEventListener("click", resetSelection);

dropZone.addEventListener("keydown", (event) => {
  if (isProcessing) return;
  if (event.key === "Enter" || event.key === " ") {
    event.preventDefault();
    imageInput.click();
  }
});

["dragenter", "dragover"].forEach((eventName) => {
  dropZone.addEventListener(eventName, (event) => {
    event.preventDefault();
    dropZone.classList.add("is-dragging");
  });
});

["dragleave", "drop"].forEach((eventName) => {
  dropZone.addEventListener(eventName, (event) => {
    event.preventDefault();
    dropZone.classList.remove("is-dragging");
  });
});

dropZone.addEventListener("drop", (event) => {
  setSelectedFiles(Array.from(event.dataTransfer.files));
});

document.querySelectorAll("[data-copy]").forEach((button) => {
  button.addEventListener("click", () => {
    const input = document.getElementById(button.dataset.copy);
    copyText(input.value.trim(), copyFeedback);
  });
});

document.querySelector("#copy-all-button").addEventListener("click", () => {
  const details = [
    ["Reference number", resultInputs.reference.value.trim()],
    ["Date", resultInputs.date.value.trim()],
    ["Time", resultInputs.time.value.trim()]
  ].filter(([, value]) => value);
  copyText(details.map(([label, value]) => `${label}: ${value}`).join("\n"), copyFeedback);
});

document.querySelector("#copy-batch-button").addEventListener("click", () => {
  const rows = [["Screenshot", "Reference number", "Date", "Time"]];
  batchResults.forEach((result, index) => {
    const valueFor = (field) => batchTableBody.querySelector(
      `[data-batch-index="${index}"][data-batch-field="${field}"]`
    ).value.trim().replace(/[\t\r\n]+/g, " ");
    rows.push([result.name, valueFor("reference"), valueFor("date"), valueFor("time")]);
  });
  const table = rows.map((row) => row.map((value) => value.replace(/[\t\r\n]+/g, " ")).join("\t")).join("\n");
  copyText(table, batchCopyFeedback);
});

window.addEventListener("beforeunload", () => {
  if (previewUrl) URL.revokeObjectURL(previewUrl);
  if (workerInstance) workerInstance.terminate();
});
