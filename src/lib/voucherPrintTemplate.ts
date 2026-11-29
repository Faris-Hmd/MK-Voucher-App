export interface VoucherPrintTemplateOptions {
  codes: string[];
  networkName: string;
  profileName: string;
  printedAt?: Date;
}

const escapeHtml = (str: string): string =>
  String(str)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');

const sanitizeFilenamePart = (str: string, fallback: string): string =>
  str.replace(/[|/\\:*?"<>]+/g, ' ').replace(/\s+/g, ' ').trim() || fallback;

const WIFI_ICON_SVG = `<svg class="wifi-ico" viewBox="0 0 16 14" xmlns="http://www.w3.org/2000/svg"><circle cx="8" cy="11.5" r="1.4" fill="#000"/><path d="M5 8.8 Q8 6.3 11 8.8" fill="none" stroke="#000" stroke-width="1.3" stroke-linecap="round"/><path d="M2.2 6 Q8 1.8 13.8 6" fill="none" stroke="#000" stroke-width="1.3" stroke-linecap="round"/></svg>`;

// Exact mikman-app A4 layout: 7 cols x 14 rows = 98 cards per page
const ITEMS_PER_PAGE = 7 * 14;

/**
 * Generates clean human-readable PDF names: "<WiFi> - <Profile> (<Count>).pdf"
 */
export function buildVoucherPdfNames(
  networkName: string,
  profileName: string,
  count: number
): { baseName: string; fileName: string } {
  const safeWifi = sanitizeFilenamePart(networkName, 'WiFi');
  const safeProfile = sanitizeFilenamePart(profileName, 'Profile');
  const baseName = `${safeWifi} - ${safeProfile} (${count})`;
  return { baseName, fileName: `${baseName}.pdf` };
}

/**
 * Builds the A4 portrait HTML document for printing/exporting a batch of voucher PINs.
 */
export function buildVoucherPrintHtml({
  codes,
  networkName,
  profileName,
  printedAt = new Date(),
}: VoucherPrintTemplateOptions): string {
  const escapedNetwork = escapeHtml(networkName);
  const escapedProfile = escapeHtml(profileName);
  const formattedDate = escapeHtml(
    printedAt.toLocaleString('en-US', {
      year: 'numeric',
      month: 'short',
      day: 'numeric',
      hour: '2-digit',
      minute: '2-digit',
    })
  );

  const pagesHtml: string[] = [];
  for (let i = 0; i < codes.length; i += ITEMS_PER_PAGE) {
    const pageCodes = codes.slice(i, i + ITEMS_PER_PAGE);
    const cardsHtml = pageCodes
      .map(
        (code) => `
            <div class="card">
              <div class="wifi-row">${WIFI_ICON_SVG}<span class="wifi-name">${escapedNetwork}</span></div>
              <div class="pin">${escapeHtml(code)}</div>
              <div class="profile">${escapedProfile}</div>
            </div>`
      )
      .join('');

    pagesHtml.push(`
          <div class="page">
            <div class="page-header">
              <span>WiFi: ${escapedNetwork} | Profile: ${escapedProfile} | Vouchers: ${codes.length}</span>
              <span>Printed: ${formattedDate}</span>
            </div>
            <div class="grid">${cardsHtml}</div>
          </div>
        `);
  }

  return `
        <!DOCTYPE html>
        <html>
          <head>
            <meta charset="utf-8" />
            <link rel="preconnect" href="https://fonts.googleapis.com" />
            <link rel="preconnect" href="https://fonts.gstatic.com" crossorigin />
            <link href="https://fonts.googleapis.com/css2?family=Cairo:wght@600;700;800&display=swap" rel="stylesheet" />
            <style>
              @page { size: A4 portrait; margin: 0; }
              * { box-sizing: border-box; margin: 0; padding: 0; }
              html, body {
                width: 210mm;
                background: #ffffff;
                font-family: "Cairo", "Noto Sans Arabic", "Roboto", -apple-system, BlinkMacSystemFont, sans-serif;
                -webkit-print-color-adjust: exact;
                print-color-adjust: exact;
                -webkit-font-smoothing: antialiased;
              }
              .page {
                width: 210mm;
                height: 297mm;
                padding: 9mm 8.6mm 7mm 8.6mm;
                page-break-after: always;
                break-after: page;
                overflow: hidden;
              }
              .page:last-child { page-break-after: auto; break-after: auto; }
              .page-header {
                display: flex;
                justify-content: space-between;
                align-items: center;
                font-size: 3mm;
                font-weight: 600;
                color: #404040;
                padding-bottom: 1.5mm;
                margin-bottom: 2.2mm;
                border-bottom: 0.3mm solid #cccccc;
              }
              .grid {
                display: grid;
                grid-template-columns: repeat(7, 26.5mm);
                grid-auto-rows: 18.5mm;
                column-gap: 1.2mm;
                row-gap: 0.8mm;
              }
              .card {
                width: 26.5mm;
                height: 18.5mm;
                border: 0.3mm solid #333333;
                border-radius: 1.2mm;
                display: flex;
                flex-direction: column;
                align-items: center;
                justify-content: space-evenly;
                padding: 0.9mm 1mm 1.2mm 1mm;
                overflow: hidden;
              }
              .wifi-row {
                display: flex;
                align-items: center;
                justify-content: center;
                gap: 0.9mm;
                max-width: 100%;
              }
              .wifi-ico { width: 2.8mm; height: 2.4mm; flex-shrink: 0; }
              .wifi-name {
                font-size: 2.7mm;
                font-weight: 800;
                color: #000000;
                line-height: 1.3;
                white-space: nowrap;
                overflow: hidden;
                text-overflow: ellipsis;
              }
              .pin {
                font-size: 3.85mm;
                font-weight: 800;
                color: #000000;
                letter-spacing: 0.2mm;
                line-height: 1.05;
              }
              .profile {
                font-size: 2.5mm;
                font-weight: 700;
                color: #333333;
                line-height: 1.35;
                white-space: nowrap;
                max-width: 100%;
              }
            </style>
          </head>
          <body>${pagesHtml.join('')}</body>
        </html>
      `;
}
