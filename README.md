# GCash Receipt Reader

A browser-based tool that reads the reference number, date, and time from a GCash receipt screenshot.

## Run

Open `index.html` in a modern browser. Choose or drop one or more PNG, JPG, WEBP, or BMP screenshots, then select **Read screenshot(s)**. A single screenshot shows editable detail fields; multiple screenshots show editable rows in a table. You can copy the table as tab-separated text for a spreadsheet.

Text recognition is performed in the browser with Tesseract.js. The image is not uploaded, but the page loads the OCR library and language data from public CDNs, so an internet connection is required the first time.
