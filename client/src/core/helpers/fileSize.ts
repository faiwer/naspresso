/** Formats bytes using binary units (KiB, MiB, and so on). */
export const formatFileSize = (bytes: number) => {
  let unitIndex = 0;
  let size = bytes;
  while (size >= 1024 && unitIndex < sizeUnits.length - 1) {
    size /= 1024;
    unitIndex++;
  }
  return `${sizeFormat.format(size)} ${sizeUnits[unitIndex]}`;
};

const sizeUnits = ["B", "KiB", "MiB", "GiB", "TiB", "PiB", "EiB"];
const sizeFormat = new Intl.NumberFormat(undefined, {
  maximumFractionDigits: 1,
});
