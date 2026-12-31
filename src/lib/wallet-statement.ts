import PDFDocument from "pdfkit";
import fs from "fs";
import path from "path";
import { PROJECT_ROOT } from "./root";

export interface StatementTxn {
  createdAt: Date | string;
  description: string | null;
  type: string;
  status: string;
  amount: number;
}

export interface StatementData {
  name: string;
  email: string;
  generatedAt: Date;
  transactions: StatementTxn[];
}

const DEBIT_TYPES = new Set([
  "WITHDRAWAL",
  "CREDIT_WITHDRAWAL",
  "SERVICE_PAYMENT",
  "COMMISSION",
  "SUBSCRIPTION",
]);

export function isDebitType(type: string): boolean {
  return DEBIT_TYPES.has(type);
}

const YELLOW = "#FFC400";
const DARK_GOLD = "#7C5700";
const INK = "#111111";
const MUTED = "#5B6479";
const LINE = "#F3E2A7";

function fmt(n: number): string {
  return Math.abs(n).toLocaleString("en-IN", {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  });
}

function fmtDate(d: Date | string): string {
  const dt = d instanceof Date ? d : new Date(d);
  return isNaN(dt.getTime())
    ? "-"
    : dt.toLocaleDateString("en-IN", { day: "2-digit", month: "short", year: "numeric" });
}

/** Wallet transaction statement PDF with the exact Grit&Gigs logo mark
 *  (public/pulse/logo-mark.png) + PULSE black/yellow. */
export function generateWalletStatementPdf(data: StatementData): Promise<Buffer> {
  return new Promise((resolve, reject) => {
    try {
      const doc = new PDFDocument({ size: "A4", margin: 48 });
      const chunks: Buffer[] = [];
      doc.on("data", (c: Buffer) => chunks.push(c));
      doc.on("end", () => resolve(Buffer.concat(chunks)));
      doc.on("error", reject);

      const left = 48;
      const right = doc.page.width - 48;
      const width = right - left;

      // Header: PULSE logo mark + black lockup on white
      const logoPath = path.join(PROJECT_ROOT, "public", "pulse", "logo-mark.png");
      let textX = left;
      if (fs.existsSync(logoPath)) {
        doc.image(logoPath, left, 44, { width: 36, height: 36 });
        textX = left + 44;
      }
      // Lockup on ONE line, same baseline, never wraps.
      doc.font("Helvetica-Bold").fontSize(22);
      const gritW = doc.widthOfString("Grit");
      doc.fillColor(INK).text("Grit", textX, 50, { lineBreak: false });
      doc.fillColor(INK).text("&Gigs PULSE", textX + gritW, 50, { lineBreak: false });
      doc.font("Helvetica").fontSize(9).fillColor(MUTED)
        .text("gritandgigs.in", textX, 72);
      doc.font("Helvetica-Bold").fontSize(15).fillColor(INK)
        .text("Transaction Statement", left, 50, { width, align: "right" });
      doc.font("Helvetica").fontSize(9).fillColor(MUTED)
        .text(
          "Generated " +
            data.generatedAt.toLocaleString("en-IN", {
              day: "2-digit", month: "short", year: "numeric",
              hour: "2-digit", minute: "2-digit",
            }),
          left, 72, { width, align: "right" },
        );

      doc.moveTo(left, 98).lineTo(right, 98).strokeColor(YELLOW).lineWidth(2).stroke();

      // Account
      doc.font("Helvetica-Bold").fontSize(11).fillColor(INK).text(data.name || "Account holder", left, 112);
      doc.font("Helvetica").fontSize(9.5).fillColor(MUTED).text(data.email || "", left, 128);

      // Table
      const cols = [
        { label: "Date", x: left, w: 78 },
        { label: "Description", x: left + 82, w: 178 },
        { label: "Type", x: left + 264, w: 92 },
        { label: "Status", x: left + 360, w: 62 },
        { label: "Amount (INR)", x: left + 426, w: width - 426, align: "right" as const },
      ];
      let y = 152;
      const header = () => {
        doc.rect(left, y, width, 22).fillColor(YELLOW).fill();
        doc.font("Helvetica-Bold").fontSize(8.5).fillColor(INK);
        for (const c of cols) doc.text(c.label, c.x + 4, y + 7, { width: c.w - 8, align: c.align || "left" });
        y += 22;
      };
      header();

      let credits = 0;
      let debits = 0;
      if (!data.transactions.length) {
        doc.font("Helvetica").fontSize(10).fillColor(MUTED)
          .text("No transactions yet.", left, y + 14, { width, align: "center" });
        y += 44;
      }
      for (const t of data.transactions) {
        const debit = isDebitType(t.type);
        if (t.status === "COMPLETED") {
          if (debit) debits += Number(t.amount || 0);
          else credits += Number(t.amount || 0);
        }
        const desc = String(t.description || t.type || "Transaction");
        doc.font("Helvetica").fontSize(8.5);
        const descH = doc.heightOfString(desc, { width: cols[1].w - 8 });
        const rowH = Math.max(20, descH + 10);
        if (y + rowH > doc.page.height - 110) {
          doc.addPage();
          y = 48;
          header();
        }
        doc.font("Helvetica").fontSize(8.5).fillColor(INK);
        doc.text(fmtDate(t.createdAt), cols[0].x + 4, y + 6, { width: cols[0].w - 8 });
        doc.text(desc, cols[1].x + 4, y + 6, { width: cols[1].w - 8 });
        doc.fillColor(MUTED).text(String(t.type).replace(/_/g, " "), cols[2].x + 4, y + 6, { width: cols[2].w - 8 });
        doc.text(String(t.status), cols[3].x + 4, y + 6, { width: cols[3].w - 8 });
        doc.font("Helvetica-Bold").fillColor(debit ? "#C62828" : "#1A9E6C")
          .text((debit ? "- " : "+ ") + fmt(Number(t.amount || 0)), cols[4].x + 4, y + 6, {
            width: cols[4].w - 8, align: "right",
          });
        y += rowH;
        doc.moveTo(left, y).lineTo(right, y).strokeColor(LINE).lineWidth(0.7).stroke();
      }

      // Totals (completed only)
      y += 14;
      if (y > doc.page.height - 130) { doc.addPage(); y = 48; }
      const tx = right - 230;
      doc.font("Helvetica").fontSize(10).fillColor(MUTED);
      doc.text("Total credits", tx, y); doc.fillColor("#1A9E6C").font("Helvetica-Bold")
        .text("+ " + fmt(credits), tx, y, { width: 230, align: "right" });
      y += 18;
      doc.font("Helvetica").fillColor(MUTED).text("Total debits", tx, y);
      doc.fillColor("#C62828").font("Helvetica-Bold")
        .text("- " + fmt(debits), tx, y, { width: 230, align: "right" });
      y += 18;
      doc.moveTo(tx, y).lineTo(right, y).strokeColor(LINE).stroke();
      y += 8;
      doc.font("Helvetica-Bold").fontSize(11).fillColor(INK).text("Net", tx, y);
      doc.fillColor(DARK_GOLD).text((credits - debits < 0 ? "- " : "+ ") + fmt(credits - debits), tx, y, {
        width: 230, align: "right",
      });

      // Footer
      doc.font("Helvetica").fontSize(8).fillColor(MUTED).text(
        "This statement was generated from your Grit&Gigs account. Amounts in INR. Totals include completed transactions only.",
        left, doc.page.height - 64, { width, align: "center" },
      );

      doc.end();
    } catch (err) {
      reject(err);
    }
  });
}

export interface ReceiptData extends StatementData { transaction: StatementTxn & { id: string }; }

/** Single-payment receipt PDF, same logo + one-line lockup. */
export function generateTransactionReceiptPdf(data: ReceiptData): Promise<Buffer> {
  return new Promise((resolve, reject) => {
    try {
      const doc = new PDFDocument({ size: "A4", margin: 48 });
      const chunks: Buffer[] = [];
      doc.on("data", (c: Buffer) => chunks.push(c));
      doc.on("end", () => resolve(Buffer.concat(chunks)));
      doc.on("error", reject);
      const left = 48, right = doc.page.width - 48, width = right - left;
      const logoPath = path.join(PROJECT_ROOT, "public", "pulse", "logo-mark.png");
      let textX = left;
      if (fs.existsSync(logoPath)) { doc.image(logoPath, left, 44, { width: 36, height: 36 }); textX = left + 44; }
      doc.font("Helvetica-Bold").fontSize(22);
      const gritW = doc.widthOfString("Grit");
      doc.fillColor(INK).text("Grit", textX, 50, { lineBreak: false });
      doc.fillColor(INK).text("&Gigs PULSE", textX + gritW, 50, { lineBreak: false });
      doc.font("Helvetica").fontSize(9).fillColor(MUTED).text("gritandgigs.in", textX, 72);
      doc.font("Helvetica-Bold").fontSize(15).fillColor(INK).text("Payment Receipt", left, 50, { width, align: "right" });
      doc.moveTo(left, 98).lineTo(right, 98).strokeColor(YELLOW).lineWidth(2).stroke();
      const t = data.transaction, debit = isDebitType(t.type);
      const dt = new Date(t.createdAt);
      const rows: Array<[string, string]> = [
        ["Receipt for", data.name || "Account holder"],
        ["Email", data.email || "-"],
        ["Transaction ID", t.id],
        ["Date & time", isNaN(dt.getTime()) ? "-" : dt.toLocaleString("en-IN", { day: "2-digit", month: "short", year: "numeric", hour: "2-digit", minute: "2-digit" })],
        ["Description", String(t.description || t.type || "Transaction")],
        ["Type", String(t.type).replace(/_/g, " ")],
        ["Status", String(t.status)],
        ["Direction", debit ? "Paid out / debit" : "Received / credit"],
      ];
      let y = 124;
      for (const [k, v] of rows) {
        doc.font("Helvetica").fontSize(10).fillColor(MUTED).text(k, left, y, { width: 150 });
        doc.font("Helvetica-Bold").fillColor(INK).text(v, left + 160, y, { width: width - 160 });
        y += Math.max(24, doc.heightOfString(v, { width: width - 160 }) + 12);
        doc.moveTo(left, y - 6).lineTo(right, y - 6).strokeColor(LINE).lineWidth(0.7).stroke();
      }
      y += 16;
      doc.roundedRect(left, y, width, 64, 10).fillColor("#F4F1FF").fill();
      doc.font("Helvetica").fontSize(10).fillColor(MUTED).text("Amount (INR)", left + 18, y + 12);
      doc.font("Helvetica-Bold").fontSize(22).fillColor(debit ? "#C62828" : "#1A9E6C")
        .text((debit ? "- " : "+ ") + fmt(Number(t.amount || 0)), left + 18, y + 28);
      doc.font("Helvetica").fontSize(8).fillColor(MUTED).text(
        "This receipt was generated from your Grit&Gigs account. Amounts in INR.",
        left, doc.page.height - 64, { width, align: "center" });
      doc.end();
    } catch (err) { reject(err); }
  });
}
