/** Item text goes into a document built as a string. */
export function escapeHtml(value: string): string {
  return value
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");
}

export function printHtml(html: string): void {
  const iframe = document.createElement("iframe");
  iframe.style.display = "none";
  document.body.appendChild(iframe);

  const frame = iframe.contentWindow;
  if (!frame) {
    iframe.remove();
    return;
  }
  // Set before the document is written: close() fires the load event.
  iframe.onload = () => {
    frame.print();
    // print() returns at once in some browsers, while they still read the frame.
    setTimeout(() => iframe.remove(), 1200);
  };
  frame.document.open();
  frame.document.write(html);
  frame.document.close();
}
