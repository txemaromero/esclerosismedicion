/**
 * Saves `data` as a JSON file on the user's computer (indented, so a person can also read it).
 * A temporary link to an in-memory Blob: nothing is sent anywhere, and the strict CSP (D-076)
 * does not apply to downloads.
 */
export function saveJsonFile(data: unknown, fileName: string): void {
  const blob = new Blob([JSON.stringify(data, null, 2)], { type: 'application/json' });
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = fileName;
  link.rel = 'noopener';
  document.body.append(link);
  link.click();
  link.remove();
  // Give the browser a moment to start the download before freeing the memory.
  setTimeout(() => {
    URL.revokeObjectURL(url);
  }, 1000);
}
