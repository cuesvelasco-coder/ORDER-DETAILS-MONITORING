import {
  formatDueDate,
  getDueMeta,
  getStatusLabel,
  getTodayDateInput,
  type OrderRecord,
} from './types';

export interface SheetExportResult {
  spreadsheetId: string;
  spreadsheetUrl: string;
  title: string;
  sheetTitle: string;
  rowCount: number;
}

export class SheetsAuthError extends Error {
  constructor(message = 'Google Sheets session expired. Please reconnect and try again.') {
    super(message);
    this.name = 'SheetsAuthError';
  }
}

const SHEETS_API_BASE = 'https://sheets.googleapis.com/v4/spreadsheets';

const HEADER_COLUMNS = [
  'Order Code',
  'Customer Name',
  'Order Details',
  'Due Date',
  'Urgency',
  'Priority',
  'Progress (%)',
  'Status',
  'Latest Update',
  'Ref Photos',
];

const COLUMN_WIDTHS = [145, 180, 300, 120, 115, 95, 100, 165, 240, 95];

export function extractSpreadsheetId(input: string): string | null {
  const trimmed = input.trim();
  if (!trimmed) return null;
  const match = trimmed.match(/\/spreadsheets\/d\/([a-zA-Z0-9-_]+)/);
  if (match?.[1]) return match[1];
  if (/^[a-zA-Z0-9-_]{20,}$/.test(trimmed)) return trimmed;
  return null;
}

function escapeSheetTitle(sheetTitle: string): string {
  return `'${sheetTitle.replace(/'/g, "''")}'`;
}

function buildSheetRows(orders: OrderRecord[], reportHeading: string): (string | number)[][] {
  const priorityCount = orders.filter((o) => o.isPriority).length;
  const readyCount = orders.filter((o) => o.status === 'done_ready').length;
  const activeCount = orders.length - readyCount;

  const metaRow = [
    `${reportHeading} · Generated ${getTodayDateInput()}`,
    `Total: ${orders.length}`,
    `Priority: ${priorityCount}`,
    `Active: ${activeCount}`,
    `Ready to Ship: ${readyCount}`,
    '',
    '',
    '',
    '',
    '',
  ];

  const dataRows = orders.map((order) => {
    const due = getDueMeta(order.dueDate, order.status);
    return [
      order.orderCode,
      order.customerName,
      order.orderDetails,
      formatDueDate(order.dueDate),
      due.label,
      order.isPriority ? 'PRIORITY' : 'Normal',
      order.progress / 100,
      getStatusLabel(order.status, order.progress),
      order.progressNote || '',
      order.imageCount,
    ];
  });

  return [HEADER_COLUMNS, ...dataRows, [], metaRow];
}

function buildFormattingRequests(
  sheetId: number,
  orders: OrderRecord[],
): Record<string, unknown>[] {
  const colCount = HEADER_COLUMNS.length;
  const totalDataRows = orders.length;
  const metaRowIndex = totalDataRows + 2; // 0-indexed: row 0 header, rows 1..N data, row N+1 blank, row N+2 summary

  const requests: Record<string, unknown>[] = [
    // Freeze header row
    {
      updateSheetProperties: {
        properties: {
          sheetId,
          gridProperties: {
            frozenRowCount: 1,
          },
        },
        fields: 'gridProperties.frozenRowCount',
      },
    },
    // Header row styling: Velasco Cues obsidian black + crisp white bold + gold bottom border
    {
      repeatCell: {
        range: {
          sheetId,
          startRowIndex: 0,
          endRowIndex: 1,
          startColumnIndex: 0,
          endColumnIndex: colCount,
        },
        cell: {
          userEnteredFormat: {
            backgroundColor: { red: 0.071, green: 0.071, blue: 0.078 }, // #121214
            textFormat: {
              foregroundColor: { red: 0.96, green: 0.96, blue: 0.95 },
              bold: true,
              fontSize: 10,
            },
            verticalAlignment: 'MIDDLE',
            wrapStrategy: 'WRAP',
            borders: {
              bottom: {
                style: 'SOLID_MEDIUM',
                color: { red: 0.831, green: 0.627, blue: 0.09 }, // #D4A017
              },
            },
          },
        },
        fields:
          'userEnteredFormat(backgroundColor,textFormat,verticalAlignment,wrapStrategy,borders.bottom)',
      },
    },
    // Set explicit column widths for clean reading & printing
    ...COLUMN_WIDTHS.map((pixelSize, idx) => ({
      updateDimensionProperties: {
        range: {
          sheetId,
          dimension: 'COLUMNS',
          startIndex: idx,
          endIndex: idx + 1,
        },
        properties: { pixelSize },
        fields: 'pixelSize',
      },
    })),
    // Header row height
    {
      updateDimensionProperties: {
        range: {
          sheetId,
          dimension: 'ROWS',
          startIndex: 0,
          endIndex: 1,
        },
        properties: { pixelSize: 36 },
        fields: 'pixelSize',
      },
    },
  ];

  if (totalDataRows > 0) {
    // Base wrapping & alignment for data rows
    requests.push({
      repeatCell: {
        range: {
          sheetId,
          startRowIndex: 1,
          endRowIndex: 1 + totalDataRows,
          startColumnIndex: 0,
          endColumnIndex: colCount,
        },
        cell: {
          userEnteredFormat: {
            verticalAlignment: 'MIDDLE',
            wrapStrategy: 'WRAP',
            textFormat: { fontSize: 10 },
          },
        },
        fields: 'userEnteredFormat(verticalAlignment,wrapStrategy,textFormat.fontSize)',
      },
    });

    // Format Progress column as percentage (column index 6 = G)
    requests.push({
      repeatCell: {
        range: {
          sheetId,
          startRowIndex: 1,
          endRowIndex: 1 + totalDataRows,
          startColumnIndex: 6,
          endColumnIndex: 7,
        },
        cell: {
          userEnteredFormat: {
            numberFormat: { type: 'PERCENT', pattern: '0%' },
            horizontalAlignment: 'RIGHT',
          },
        },
        fields: 'userEnteredFormat(numberFormat,horizontalAlignment)',
      },
    });

    // Right-align Ref Photos count (column index 9 = J)
    requests.push({
      repeatCell: {
        range: {
          sheetId,
          startRowIndex: 1,
          endRowIndex: 1 + totalDataRows,
          startColumnIndex: 9,
          endColumnIndex: 10,
        },
        cell: {
          userEnteredFormat: {
            horizontalAlignment: 'CENTER',
          },
        },
        fields: 'userEnteredFormat.horizontalAlignment',
      },
    });

    // Subtle borders around data table
    requests.push({
      updateBorders: {
        range: {
          sheetId,
          startRowIndex: 0,
          endRowIndex: 1 + totalDataRows,
          startColumnIndex: 0,
          endColumnIndex: colCount,
        },
        innerHorizontal: {
          style: 'SOLID',
          color: { red: 0.89, green: 0.87, blue: 0.84 },
        },
        innerVertical: {
          style: 'SOLID',
          color: { red: 0.92, green: 0.91, blue: 0.88 },
        },
        bottom: {
          style: 'SOLID',
          color: { red: 0.75, green: 0.72, blue: 0.66 },
        },
      },
    });

    // Row-level highlights for Priority & Ready to Ship
    orders.forEach((order, i) => {
      const rowIdx = i + 1;
      if (order.isPriority) {
        requests.push({
          repeatCell: {
            range: {
              sheetId,
              startRowIndex: rowIdx,
              endRowIndex: rowIdx + 1,
              startColumnIndex: 5,
              endColumnIndex: 6,
            },
            cell: {
              userEnteredFormat: {
                textFormat: {
                  foregroundColor: { red: 0.72, green: 0.11, blue: 0.11 },
                  bold: true,
                },
                backgroundColor: { red: 0.996, green: 0.949, blue: 0.949 },
              },
            },
            fields: 'userEnteredFormat(textFormat,backgroundColor)',
          },
        });
      }
      if (order.status === 'done_ready') {
        requests.push({
          repeatCell: {
            range: {
              sheetId,
              startRowIndex: rowIdx,
              endRowIndex: rowIdx + 1,
              startColumnIndex: 7,
              endColumnIndex: 8,
            },
            cell: {
              userEnteredFormat: {
                textFormat: {
                  foregroundColor: { red: 0.08, green: 0.45, blue: 0.24 },
                  bold: true,
                },
                backgroundColor: { red: 0.925, green: 0.992, blue: 0.953 },
              },
            },
            fields: 'userEnteredFormat(textFormat,backgroundColor)',
          },
        });
      }
    });
  }

  // Summary row styling
  requests.push({
    repeatCell: {
      range: {
        sheetId,
        startRowIndex: metaRowIndex,
        endRowIndex: metaRowIndex + 1,
        startColumnIndex: 0,
        endColumnIndex: colCount,
      },
      cell: {
        userEnteredFormat: {
          backgroundColor: { red: 0.957, green: 0.953, blue: 0.937 },
          textFormat: {
            bold: true,
            fontSize: 10,
            foregroundColor: { red: 0.08, green: 0.08, blue: 0.09 },
          },
          verticalAlignment: 'MIDDLE',
        },
      },
      fields: 'userEnteredFormat(backgroundColor,textFormat,verticalAlignment)',
    },
  });

  return requests;
}

async function sheetsFetch<T>(url: string, accessToken: string, init?: RequestInit): Promise<T> {
  const res = await fetch(url, {
    ...init,
    headers: {
      Authorization: `Bearer ${accessToken}`,
      'Content-Type': 'application/json',
      ...(init?.headers ?? {}),
    },
  });

  if (res.status === 401) {
    throw new SheetsAuthError();
  }

  if (!res.ok) {
    let msg = `Google Sheets request failed (${res.status}).`;
    try {
      const errBody = (await res.json()) as { error?: { message?: string } };
      if (errBody?.error?.message) {
        msg = errBody.error.message;
      }
    } catch {
      // Keep default error message
    }
    throw new Error(msg);
  }

  return (await res.json()) as T;
}

interface SpreadsheetMetaResponse {
  spreadsheetId: string;
  spreadsheetUrl: string;
  properties: { title: string };
  sheets: Array<{
    properties: {
      sheetId: number;
      title: string;
    };
  }>;
}

export async function createOrdersGoogleSheet(
  accessToken: string,
  orders: OrderRecord[],
  title: string,
): Promise<SheetExportResult> {
  const cleanTitle = title.trim() || `Velasco Cues — Order Monitoring (${getTodayDateInput()})`;
  const desiredTab = 'Orders';

  const created = await sheetsFetch<SpreadsheetMetaResponse>(SHEETS_API_BASE, accessToken, {
    method: 'POST',
    body: JSON.stringify({
      properties: { title: cleanTitle },
      sheets: [
        {
          properties: {
            title: desiredTab,
            gridProperties: {
              rowCount: Math.max(50, orders.length + 10),
              columnCount: HEADER_COLUMNS.length,
              frozenRowCount: 1,
            },
          },
        },
      ],
    }),
  });

  const firstSheet = created.sheets?.[0]?.properties;
  if (!firstSheet) {
    throw new Error('Spreadsheet was created but no worksheet tab was returned.');
  }

  const rows = buildSheetRows(orders, cleanTitle);
  const range = `${escapeSheetTitle(firstSheet.title)}!A1`;

  await sheetsFetch(
    `${SHEETS_API_BASE}/${encodeURIComponent(created.spreadsheetId)}/values/${encodeURIComponent(range)}?valueInputOption=USER_ENTERED`,
    accessToken,
    {
      method: 'PUT',
      body: JSON.stringify({ values: rows }),
    },
  );

  await sheetsFetch(
    `${SHEETS_API_BASE}/${encodeURIComponent(created.spreadsheetId)}:batchUpdate`,
    accessToken,
    {
      method: 'POST',
      body: JSON.stringify({
        requests: buildFormattingRequests(firstSheet.sheetId, orders),
      }),
    },
  );

  return {
    spreadsheetId: created.spreadsheetId,
    spreadsheetUrl:
      created.spreadsheetUrl ||
      `https://docs.google.com/spreadsheets/d/${created.spreadsheetId}/edit`,
    title: created.properties.title,
    sheetTitle: firstSheet.title,
    rowCount: orders.length,
  };
}

export async function updateExistingGoogleSheet(
  accessToken: string,
  spreadsheetId: string,
  orders: OrderRecord[],
  reportHeading: string,
): Promise<SheetExportResult> {
  // Always inspect actual spreadsheet metadata first (never hardcode "Sheet1")
  const meta = await sheetsFetch<SpreadsheetMetaResponse>(
    `${SHEETS_API_BASE}/${encodeURIComponent(spreadsheetId)}?fields=spreadsheetId,spreadsheetUrl,properties.title,sheets.properties(sheetId,title)`,
    accessToken,
  );

  const firstSheet = meta.sheets?.[0]?.properties;
  if (!firstSheet) {
    throw new Error('No worksheet tab found in that Google Sheet.');
  }

  const escapedTab = escapeSheetTitle(firstSheet.title);
  const clearRange = `${escapedTab}!A1:Z5000`;

  await sheetsFetch(
    `${SHEETS_API_BASE}/${encodeURIComponent(spreadsheetId)}/values/${encodeURIComponent(clearRange)}:clear`,
    accessToken,
    { method: 'POST', body: '{}' },
  );

  const rows = buildSheetRows(orders, reportHeading || meta.properties.title);
  const writeRange = `${escapedTab}!A1`;

  await sheetsFetch(
    `${SHEETS_API_BASE}/${encodeURIComponent(spreadsheetId)}/values/${encodeURIComponent(writeRange)}?valueInputOption=USER_ENTERED`,
    accessToken,
    {
      method: 'PUT',
      body: JSON.stringify({ values: rows }),
    },
  );

  await sheetsFetch(
    `${SHEETS_API_BASE}/${encodeURIComponent(spreadsheetId)}:batchUpdate`,
    accessToken,
    {
      method: 'POST',
      body: JSON.stringify({
        requests: buildFormattingRequests(firstSheet.sheetId, orders),
      }),
    },
  );

  return {
    spreadsheetId: meta.spreadsheetId,
    spreadsheetUrl:
      meta.spreadsheetUrl ||
      `https://docs.google.com/spreadsheets/d/${meta.spreadsheetId}/edit`,
    title: meta.properties.title,
    sheetTitle: firstSheet.title,
    rowCount: orders.length,
  };
}
