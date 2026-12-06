import jsPDF from 'jspdf';
import autoTable from 'jspdf-autotable';
import writeXlsxFile, { type Row, type SheetData } from 'write-excel-file/browser';
import type { ReportCategory, ReportEntry } from '../types';
import { formatDateID, formatRupiah } from './format';

export async function exportRecapToExcel(
  entries: ReportEntry[],
  categories: ReportCategory[],
  periodLabel: string
) {
  const summaryData: SheetData = [
    [
      { value: 'Kategori', fontWeight: 'bold' },
      { value: 'Jumlah Aktivitas', fontWeight: 'bold' },
      { value: 'Total Nilai / Jumlah', fontWeight: 'bold' },
    ],
    ...categories.map((cat): Row => {
      const catEntries = entries.filter((e) => e.category_id === cat.id);
      const totalNum = catEntries.reduce((acc, e) => acc + (e.numeric_value || 0), 0);
      return [
        { type: String, value: cat.name },
        { type: Number, value: catEntries.length },
        { type: Number, value: totalNum },
      ];
    }),
  ];

  const sheets = [
    {
      sheet: 'Ringkasan',
      data: summaryData,
    },
    ...categories.map((cat) => {
      const catEntries = entries.filter((e) => e.category_id === cat.id);
      const headerRow: Row = [
        { value: 'No.', fontWeight: 'bold' },
        { value: 'Tanggal', fontWeight: 'bold' },
        { value: 'Petugas', fontWeight: 'bold' },
        { value: 'Tim', fontWeight: 'bold' },
        ...cat.fields.map((f) => ({ value: f.label, fontWeight: 'bold' as const })),
      ];

      const bodyRows: Row[] =
        catEntries.length > 0
          ? catEntries.map((e, idx): Row => [
              { type: Number, value: idx + 1 },
              { type: String, value: formatDateID(e.entry_date) },
              { type: String, value: e.user_name },
              { type: String, value: e.team_name || '-' },
              ...cat.fields.map((f) => {
                const raw = e.values[f.field_key] || '';
                if (f.field_type === 'currency' || f.field_type === 'number') {
                  const num = Number(String(raw).replace(/[^0-9.-]/g, ''));
                  return Number.isFinite(num) && raw !== ''
                    ? { type: Number, value: num }
                    : { type: String, value: raw || '-' };
                }
                return { type: String, value: raw || '-' };
              }),
            ])
          : [[{ type: String, value: 'Belum ada data pada periode ini' }]];

      const sheetName = cat.name.replace(/[\\/?*[\]]/g, '').slice(0, 28) || 'Kategori';
      return {
        sheet: sheetName,
        data: [headerRow, ...bodyRows] as SheetData,
      };
    }),
  ];

  await writeXlsxFile(sheets).toFile(
    `Rekap_Daily_Performance_Report_${periodLabel.replace(/\s+/g, '_')}.xlsx`
  );
}

export function exportBookPDF(
  entries: ReportEntry[],
  categories: ReportCategory[],
  options: {
    orientation: 'landscape' | 'portrait';
    periodLabel: string;
    officerName: string;
    teamName: string;
    companyName: string;
  }
) {
  // Physical daily report book size: 21 x 16 cm (210mm x 160mm)
  const format: [number, number] = options.orientation === 'landscape' ? [210, 160] : [160, 210];
  const doc = new jsPDF({
    orientation: options.orientation,
    unit: 'mm',
    format,
  });

  const pageWidth = doc.internal.pageSize.getWidth();

  // Header band (Navy #0A2259 + Gold #EAB308)
  doc.setFillColor(10, 34, 89);
  doc.rect(0, 0, pageWidth, 20, 'F');
  doc.setFillColor(234, 179, 8);
  doc.rect(0, 20, pageWidth, 1.5, 'F');

  doc.setTextColor(255, 255, 255);
  doc.setFontSize(11);
  doc.setFont('helvetica', 'bold');
  doc.text('DAILY PERFORMANCE REPORT', 10, 9);
  doc.setFontSize(7.5);
  doc.setFont('helvetica', 'normal');
  doc.text(`${options.companyName} — Water Bumblebee 11298 Team Work`, 10, 15);

  doc.setFontSize(8);
  doc.text(`Periode: ${options.periodLabel}`, pageWidth - 10, 9, { align: 'right' });
  doc.text(`Petugas: ${options.officerName} (${options.teamName})`, pageWidth - 10, 15, { align: 'right' });

  let cursorY = 27;

  categories.forEach((cat, catIdx) => {
    const catEntries = entries.filter((e) => e.category_id === cat.id);
    if (catIdx > 0 && cursorY > doc.internal.pageSize.getHeight() - 45) {
      doc.addPage(format, options.orientation);
      cursorY = 14;
    }

    doc.setTextColor(11, 27, 59);
    doc.setFontSize(9.5);
    doc.setFont('helvetica', 'bold');
    doc.text(`${catIdx + 1}. ${cat.name} (${catEntries.length} entri)`, 10, cursorY);
    cursorY += 3;

    const columns = ['No.', 'Tgl', 'Petugas', ...cat.fields.map((f) => f.label)];
    const body =
      catEntries.length > 0
        ? catEntries.map((e, i) => [
            String(i + 1),
            formatDateID(e.entry_date),
            e.user_name,
            ...cat.fields.map((f) => {
              const raw = e.values[f.field_key] || '-';
              return f.field_type === 'currency' ? formatRupiah(raw) : raw;
            }),
          ])
        : [[{ content: 'Tidak ada catatan aktivitas pada periode ini', colSpan: columns.length, styles: { halign: 'center' as const } }]];

    autoTable(doc, {
      startY: cursorY,
      head: [columns],
      body: body as never,
      margin: { left: 10, right: 10 },
      styles: {
        fontSize: 7,
        cellPadding: 2,
        textColor: [15, 23, 42],
        lineColor: [203, 213, 225],
        lineWidth: 0.2,
      },
      headStyles: {
        fillColor: [11, 27, 59],
        textColor: [255, 255, 255],
        fontStyle: 'bold',
      },
      alternateRowStyles: {
        fillColor: [248, 250, 252],
      },
    });

    const finalY = (doc as unknown as { lastAutoTable?: { finalY: number } }).lastAutoTable?.finalY || cursorY + 18;
    cursorY = finalY + 8;
  });

  // Signature block on final page
  const pageH = doc.internal.pageSize.getHeight();
  if (cursorY > pageH - 26) {
    doc.addPage(format, options.orientation);
    cursorY = 20;
  }
  doc.setFontSize(8);
  doc.setTextColor(71, 85, 105);
  doc.text('Dibuat oleh Petugas,', 18, cursorY + 4);
  doc.text('Diperiksa & Disetujui Pimpinan,', pageWidth - 65, cursorY + 4);
  doc.line(18, cursorY + 18, 65, cursorY + 18);
  doc.line(pageWidth - 65, cursorY + 18, pageWidth - 18, cursorY + 18);
  doc.text(options.officerName, 18, cursorY + 22);
  doc.text('Supervisor / Pimpinan', pageWidth - 65, cursorY + 22);

  doc.save(`Buku_Laporan_21x16cm_${options.periodLabel.replace(/\s+/g, '_')}.pdf`);
}
