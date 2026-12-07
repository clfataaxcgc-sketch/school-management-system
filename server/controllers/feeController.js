import mongoose from "mongoose";
import asyncHandler from "../utils/asyncHandler.js";
import ApiError from "../utils/ApiError.js";
import FeeStructure from "../models/FeeStructure.js";
import Invoice from "../models/Invoice.js";
import FeePayment from "../models/FeePayment.js";
import Counter from "../models/Counter.js";
import Student from "../models/Student.js";
import Class from "../models/Class.js";
import School from "../models/School.js";
import { assertYearWritable, getActiveYear } from "../services/academicYearService.js";
import { writeAudit } from "../services/auditService.js";
import {
  toMinor, toMajor, validateItems, invoiceTotals, invoiceState, PAYMENT_METHODS, formatNumber,
} from "../utils/feeRules.js";

// SCHOOL FEES: what students owe their school. Completely separate from the platform's
// subscription billing. Admin manages everything; a student may only read their OWN invoices/receipts.
// Every query is filtered by req.schoolId (from the authenticated user), never by anything the client sends.

const isId = (v) => mongoose.isValidObjectId(v);
const PERSON = { path: "user", select: "firstName lastName" };
const studentName = (s) => (s?.user ? `${s.user.firstName} ${s.user.lastName}` : "");

const nextNumber = async (schoolId, key, prefix) => {
  const c = await Counter.findOneAndUpdate({ schoolId, key }, { $inc: { seq: 1 } }, { new: true, upsert: true });
  return formatNumber(prefix, c.seq);
};

// ---- presentation ---------------------------------------------------------------------
const presentInvoice = (inv) => {
  const o = inv.toObject ? inv.toObject() : inv;
  const state = invoiceState(o);
  return {
    _id: o._id, number: o.number, currency: o.currency, academicYearId: o.academicYearId, studentId: o.studentId, structureId: o.structureId,
    items: o.items.map((i) => ({ name: i.name, amount: toMajor(i.amountMinor) })),
    subtotal: toMajor(o.subtotalMinor), discount: toMajor(o.discountMinor), discountReason: o.discountReason,
    total: toMajor(o.totalMinor), amountPaid: toMajor(o.amountPaidMinor), balance: toMajor(state.balanceMinor),
    dueDate: o.dueDate, status: state.status, overdue: state.overdue, voidedAt: o.voidedAt, voidReason: o.voidReason, createdAt: o.createdAt,
  };
};
const presentPayment = (p) => {
  const o = p.toObject ? p.toObject() : p;
  return { _id: o._id, invoiceId: o.invoiceId, receiptNumber: o.receiptNumber, amount: toMajor(o.amountMinor), method: o.method, reference: o.reference, note: o.note, receivedAt: o.receivedAt, voidedAt: o.voidedAt, voidReason: o.voidReason };
};

// ---- structures ---------------------------------------------------------------------------

const parseItems = (items) => {
  const parsed = (Array.isArray(items) ? items : []).map((i) => ({ name: typeof i?.name === "string" ? i.name.trim() : "", amountMinor: toMinor(i?.amount) }));
  const check = validateItems(parsed.map((i) => ({ ...i, amountMinor: i.amountMinor ?? 0 })));
  if (!check.ok) throw new ApiError(400, check.errors[0], check.errors);
  return { items: parsed, subtotalMinor: check.subtotalMinor };
};

const presentStructure = (s) => ({ _id: s._id, name: s.name, description: s.description, academicYearId: s.academicYearId, classId: s.classId, isActive: s.isActive, items: s.items.map((i) => ({ name: i.name, amount: toMajor(i.amountMinor) })), total: toMajor(s.items.reduce((a, i) => a + i.amountMinor, 0)) });

// @route GET /api/fees/structures?academicYearId=
const getStructures = asyncHandler(async (req, res) => {
  const filter = { schoolId: req.schoolId };
  if (isId(req.query.academicYearId)) filter.academicYearId = req.query.academicYearId;
  const rows = await FeeStructure.find(filter).sort({ createdAt: -1 }).populate("classId", "name");
  res.status(200).json({ success: true, structures: rows.map((s) => ({ ...presentStructure(s), class: s.classId && { _id: s.classId._id, name: s.classId.name }, classId: s.classId?._id || null })) });
});

const loadStructure = async (req) => {
  if (!isId(req.params.id)) throw new ApiError(400, "Invalid fee structure id");
  const s = await FeeStructure.findOne({ _id: req.params.id, schoolId: req.schoolId });
  if (!s) throw new ApiError(404, "Fee structure not found");
  return s;
};

// @route POST /api/fees/structures
const createStructure = asyncHandler(async (req, res) => {
  const { academicYearId, name, description, classId } = req.body;
  if (!isId(academicYearId) || typeof name !== "string" || !name.trim()) throw new ApiError(400, "academicYearId and name are required");
  await assertYearWritable(req.schoolId, academicYearId);
  if (classId && !(isId(classId) && (await Class.exists({ _id: classId, schoolId: req.schoolId })))) throw new ApiError(400, "Invalid class");
  const { items } = parseItems(req.body.items);
  try {
    const s = await FeeStructure.create({ schoolId: req.schoolId, academicYearId, name: name.trim(), description: description || "", classId: classId || null, items });
    res.status(201).json({ success: true, structure: presentStructure(s) });
  } catch (err) {
    if (err.code === 11000) throw new ApiError(409, "A fee structure with this name already exists for that academic year");
    throw err;
  }
});

// @route PUT /api/fees/structures/:id   (does not change invoices that were already generated)
const updateStructure = asyncHandler(async (req, res) => {
  const s = await loadStructure(req);
  await assertYearWritable(req.schoolId, s.academicYearId);
  if (typeof req.body.name === "string" && req.body.name.trim()) s.name = req.body.name.trim();
  if (req.body.description !== undefined) s.description = String(req.body.description).slice(0, 300);
  if (typeof req.body.isActive === "boolean") s.isActive = req.body.isActive;
  if (req.body.items !== undefined) s.items = parseItems(req.body.items).items;
  try { await s.save(); } catch (err) {
    if (err.code === 11000) throw new ApiError(409, "A fee structure with this name already exists for that academic year");
    throw err;
  }
  res.status(200).json({ success: true, structure: presentStructure(s) });
});

// @route DELETE /api/fees/structures/:id   (only when no invoice uses it; otherwise deactivate it)
const deleteStructure = asyncHandler(async (req, res) => {
  const s = await loadStructure(req);
  if (await Invoice.exists({ schoolId: req.schoolId, structureId: s._id })) throw new ApiError(409, "Invoices were generated from this structure. Deactivate it instead.");
  await s.deleteOne();
  res.status(200).json({ success: true, message: "Fee structure deleted" });
});

// ---- invoices ---------------------------------------------------------------------------------

const parseDueDate = (value) => {
  const d = new Date(value);
  if (!value || Number.isNaN(d.getTime())) throw new ApiError(400, "dueDate must be a valid date");
  return d;
};
const schoolCurrency = async (schoolId) => (await School.findById(schoolId).select("feeCurrency"))?.feeCurrency || "USD";

// @route POST /api/fees/structures/:id/generate   body: { dueDate, classId? , studentIds? }
// Creates one invoice per student. Idempotent: a student who already has a live invoice from this
// structure (this year) is skipped, so a double click never bills anyone twice.
const generateInvoices = asyncHandler(async (req, res) => {
  const structure = await loadStructure(req);
  if (!structure.isActive) throw new ApiError(409, "This fee structure is not active");
  await assertYearWritable(req.schoolId, structure.academicYearId);
  const dueDate = parseDueDate(req.body.dueDate);

  const filter = { schoolId: req.schoolId };
  const classId = req.body.classId || structure.classId;
  if (Array.isArray(req.body.studentIds) && req.body.studentIds.length) {
    if (!req.body.studentIds.every(isId)) throw new ApiError(400, "Invalid student id in studentIds");
    filter._id = { $in: req.body.studentIds };
  } else if (classId) {
    if (!isId(classId)) throw new ApiError(400, "Invalid classId");
    filter.class = classId;
  } else {
    throw new ApiError(400, "Choose a class or students to bill");
  }
  const students = await Student.find(filter).select("_id");
  if (students.length === 0) throw new ApiError(404, "No matching students found");

  const currency = await schoolCurrency(req.schoolId);
  const { subtotalMinor } = parseItems(structure.items.map((i) => ({ name: i.name, amount: toMajor(i.amountMinor) })));
  let created = 0;
  let skipped = 0;
  for (const student of students) {
    const exists = await Invoice.exists({ schoolId: req.schoolId, studentId: student._id, structureId: structure._id, academicYearId: structure.academicYearId, voidedAt: null });
    if (exists) { skipped += 1; continue; }
    try {
      await Invoice.create({
        schoolId: req.schoolId, academicYearId: structure.academicYearId, studentId: student._id, structureId: structure._id,
        number: await nextNumber(req.schoolId, "invoice", "INV"), currency,
        items: structure.items.map((i) => ({ name: i.name, amountMinor: i.amountMinor })),
        subtotalMinor, discountMinor: 0, totalMinor: subtotalMinor, dueDate, createdBy: req.user._id,
      });
      created += 1;
    } catch (err) {
      if (err.code === 11000) skipped += 1; else throw err; // the unique index caught a parallel duplicate
    }
  }
  res.status(201).json({ success: true, created, skipped });
});

// @route POST /api/fees/invoices   (a one-off invoice for one student)
const createInvoice = asyncHandler(async (req, res) => {
  const { studentId, dueDate } = req.body;
  if (!isId(studentId)) throw new ApiError(400, "studentId is required");
  const student = await Student.findOne({ _id: studentId, schoolId: req.schoolId }).select("_id");
  if (!student) throw new ApiError(404, "Student not found");
  const year = isId(req.body.academicYearId) ? await assertYearWritable(req.schoolId, req.body.academicYearId) : await getActiveYear(req.schoolId);
  if (!year) throw new ApiError(400, "Create and activate an academic year first");
  const { items, subtotalMinor } = parseItems(req.body.items);
  const discountMinor = req.body.discount === undefined ? 0 : toMinor(req.body.discount);
  if (discountMinor === null) throw new ApiError(400, "Invalid discount");
  const totals = invoiceTotals(subtotalMinor, discountMinor);
  if (!totals.ok) throw new ApiError(400, totals.error);

  const invoice = await Invoice.create({
    schoolId: req.schoolId, academicYearId: year._id, studentId, structureId: null, number: await nextNumber(req.schoolId, "invoice", "INV"),
    currency: await schoolCurrency(req.schoolId), items, subtotalMinor, discountMinor, discountReason: String(req.body.discountReason || "").slice(0, 200),
    totalMinor: totals.totalMinor, dueDate: parseDueDate(dueDate), createdBy: req.user._id,
  });
  res.status(201).json({ success: true, invoice: presentInvoice(invoice) });
});

const page = (q, d = 20) => {
  const p = Math.max(Number(q.page) || 1, 1);
  const l = Math.min(Math.max(Number(q.limit) || d, 1), 100);
  return { page: p, limit: l, skip: (p - 1) * l };
};

// @route GET /api/fees/invoices?studentId=&classId=&status=&overdue=true&academicYearId=&page=&limit=   (admin)
const getInvoices = asyncHandler(async (req, res) => {
  const { page: pg, limit, skip } = page(req.query);
  const filter = { schoolId: req.schoolId };
  if (isId(req.query.academicYearId)) filter.academicYearId = req.query.academicYearId;
  if (isId(req.query.studentId)) filter.studentId = req.query.studentId;
  if (isId(req.query.classId)) {
    const ids = (await Student.find({ schoolId: req.schoolId, class: req.query.classId }).select("_id")).map((s) => s._id);
    filter.studentId = { $in: ids };
  }
  const { status } = req.query;
  if (status === "void") filter.voidedAt = { $ne: null };
  else filter.voidedAt = null;
  if (status === "paid") filter.$expr = { $gte: ["$amountPaidMinor", "$totalMinor"] };
  if (status === "unpaid") filter.amountPaidMinor = 0, filter.$expr = { $gt: ["$totalMinor", 0] };
  if (status === "partial") filter.$expr = { $and: [{ $gt: ["$amountPaidMinor", 0] }, { $lt: ["$amountPaidMinor", "$totalMinor"] }] };
  if (req.query.overdue === "true") { filter.dueDate = { $lt: new Date() }; filter.$expr = { $lt: ["$amountPaidMinor", "$totalMinor"] }; }

  const [rows, total] = await Promise.all([
    Invoice.find(filter).sort({ createdAt: -1 }).skip(skip).limit(limit).populate({ path: "studentId", select: "studentId user class", populate: PERSON }),
    Invoice.countDocuments(filter),
  ]);
  res.status(200).json({
    success: true,
    invoices: rows.map((r) => ({ ...presentInvoice(r), student: { _id: r.studentId?._id, code: r.studentId?.studentId, name: studentName(r.studentId) }, studentId: r.studentId?._id })),
    pagination: { page: pg, limit, total, pages: Math.ceil(total / limit) },
  });
});

// A student may only touch their OWN invoices; admin any invoice of this school.
const loadInvoiceFor = async (req) => {
  if (!isId(req.params.id)) throw new ApiError(400, "Invalid invoice id");
  const filter = { _id: req.params.id, schoolId: req.schoolId };
  if (req.user.role === "student") {
    const me = await Student.findOne({ user: req.user._id, schoolId: req.schoolId }).select("_id");
    filter.studentId = me?._id || null;
  }
  const inv = await Invoice.findOne(filter);
  if (!inv) throw new ApiError(404, "Invoice not found");
  return inv;
};

// @route GET /api/fees/invoices/:id   (admin, or the student it belongs to)
const getInvoice = asyncHandler(async (req, res) => {
  const inv = await loadInvoiceFor(req);
  const [payments, student] = await Promise.all([
    FeePayment.find({ schoolId: req.schoolId, invoiceId: inv._id }).sort({ receivedAt: -1 }),
    Student.findOne({ _id: inv.studentId, schoolId: req.schoolId }).populate(PERSON).select("studentId user"),
  ]);
  res.status(200).json({ success: true, invoice: presentInvoice(inv), payments: payments.map(presentPayment), student: { code: student?.studentId, name: studentName(student) } });
});

// @route GET /api/fees/my/invoices   (student: their own)
const getMyInvoices = asyncHandler(async (req, res) => {
  const me = await Student.findOne({ user: req.user._id, schoolId: req.schoolId }).select("_id");
  const rows = await Invoice.find({ schoolId: req.schoolId, studentId: me?._id || null, voidedAt: null }).sort({ dueDate: -1 });
  res.status(200).json({ success: true, invoices: rows.map(presentInvoice) });
});

// @route PUT /api/fees/invoices/:id/discount   body: { discount, reason }   (admin)
const setDiscount = asyncHandler(async (req, res) => {
  const inv = await loadInvoiceFor(req);
  await assertYearWritable(req.schoolId, inv.academicYearId);
  const discountMinor = toMinor(req.body.discount);
  if (discountMinor === null) throw new ApiError(400, "Invalid discount");
  const totals = invoiceTotals(inv.subtotalMinor, discountMinor);
  if (!totals.ok) throw new ApiError(400, totals.error);
  // Atomic: the new total may never drop below what has already been paid.
  const updated = await Invoice.findOneAndUpdate(
    { _id: inv._id, schoolId: req.schoolId, voidedAt: null, amountPaidMinor: { $lte: totals.totalMinor } },
    { $set: { discountMinor, discountReason: String(req.body.reason || "").slice(0, 200), totalMinor: totals.totalMinor } },
    { new: true }
  );
  if (!updated) throw new ApiError(409, "The discount would leave the invoice with less than has already been paid, or the invoice is void");
  await writeAudit(req, { action: "fee.discount", targetType: "Invoice", targetId: inv._id, schoolId: req.schoolId, details: { discountMinor, number: inv.number } });
  res.status(200).json({ success: true, invoice: presentInvoice(updated) });
});

// @route POST /api/fees/invoices/:id/void   body: { reason }   (admin; only when nothing was paid)
const voidInvoice = asyncHandler(async (req, res) => {
  const inv = await loadInvoiceFor(req);
  const updated = await Invoice.findOneAndUpdate(
    { _id: inv._id, schoolId: req.schoolId, voidedAt: null, amountPaidMinor: 0 },
    { $set: { voidedAt: new Date(), voidReason: String(req.body.reason || "").slice(0, 200) } },
    { new: true }
  );
  if (!updated) throw new ApiError(409, "Only an unpaid, active invoice can be voided. Void its payments first.");
  await writeAudit(req, { action: "fee.invoice_void", targetType: "Invoice", targetId: inv._id, schoolId: req.schoolId, details: { number: inv.number } });
  res.status(200).json({ success: true, invoice: presentInvoice(updated) });
});

// ---- payments ------------------------------------------------------------------------------------

// @route POST /api/fees/invoices/:id/payments   body: { amount, method, reference?, note?, receivedAt? }   (admin)
// The invoice's paid amount changes through ONE atomic update that only matches while
// paid + amount <= total, so two simultaneous payments can never overpay an invoice.
const recordPayment = asyncHandler(async (req, res) => {
  const inv = await loadInvoiceFor(req);
  const amountMinor = toMinor(req.body.amount);
  if (amountMinor === null || amountMinor <= 0) throw new ApiError(400, "amount must be a number greater than 0");
  if (!PAYMENT_METHODS.includes(req.body.method)) throw new ApiError(400, `method must be one of: ${PAYMENT_METHODS.join(", ")}`);
  const receivedAt = req.body.receivedAt ? parseDueDate(req.body.receivedAt) : new Date();
  if (receivedAt.getTime() > Date.now() + 24 * 3600 * 1000) throw new ApiError(400, "receivedAt cannot be in the future");

  const updated = await Invoice.findOneAndUpdate(
    { _id: inv._id, schoolId: req.schoolId, voidedAt: null, $expr: { $lte: [{ $add: ["$amountPaidMinor", amountMinor] }, "$totalMinor"] } },
    { $inc: { amountPaidMinor: amountMinor } },
    { new: true }
  );
  if (!updated) {
    const fresh = await Invoice.findOne({ _id: inv._id, schoolId: req.schoolId });
    if (fresh?.voidedAt) throw new ApiError(409, "This invoice is void");
    throw new ApiError(409, `The payment exceeds the outstanding balance (${toMajor(fresh.totalMinor - fresh.amountPaidMinor)} ${fresh.currency})`, [], { code: "OVERPAYMENT" });
  }
  try {
    const payment = await FeePayment.create({
      schoolId: req.schoolId, invoiceId: inv._id, studentId: inv.studentId, amountMinor, method: req.body.method,
      reference: String(req.body.reference || "").slice(0, 80), note: String(req.body.note || "").slice(0, 200),
      receiptNumber: await nextNumber(req.schoolId, "receipt", "RCT"), receivedAt, receivedBy: req.user._id,
    });
    await writeAudit(req, { action: "fee.payment", targetType: "FeePayment", targetId: payment._id, schoolId: req.schoolId, details: { amountMinor, invoice: inv.number } });
    res.status(201).json({ success: true, payment: presentPayment(payment), invoice: presentInvoice(updated) });
  } catch (err) {
    await Invoice.updateOne({ _id: inv._id, schoolId: req.schoolId }, { $inc: { amountPaidMinor: -amountMinor } }); // keep the balance honest
    throw err;
  }
});

// @route POST /api/fees/payments/:id/void   body: { reason }   (admin) - reverses the payment, keeps the record
const voidPayment = asyncHandler(async (req, res) => {
  if (!isId(req.params.id)) throw new ApiError(400, "Invalid payment id");
  const payment = await FeePayment.findOneAndUpdate(
    { _id: req.params.id, schoolId: req.schoolId, voidedAt: null },
    { $set: { voidedAt: new Date(), voidedBy: req.user._id, voidReason: String(req.body.reason || "").slice(0, 200) } },
    { new: true }
  );
  if (!payment) throw new ApiError(404, "Payment not found or already voided");
  await Invoice.updateOne({ _id: payment.invoiceId, schoolId: req.schoolId }, { $inc: { amountPaidMinor: -payment.amountMinor } });
  await writeAudit(req, { action: "fee.payment_void", targetType: "FeePayment", targetId: payment._id, schoolId: req.schoolId, details: { amountMinor: payment.amountMinor, receipt: payment.receiptNumber } });
  res.status(200).json({ success: true, payment: presentPayment(payment) });
});

// @route GET /api/fees/payments/:id/receipt   (admin, or the student the payment belongs to)
const getReceipt = asyncHandler(async (req, res) => {
  if (!isId(req.params.id)) throw new ApiError(400, "Invalid payment id");
  const filter = { _id: req.params.id, schoolId: req.schoolId };
  if (req.user.role === "student") {
    const me = await Student.findOne({ user: req.user._id, schoolId: req.schoolId }).select("_id");
    filter.studentId = me?._id || null;
  }
  const payment = await FeePayment.findOne(filter);
  if (!payment) throw new ApiError(404, "Receipt not found");
  const [invoice, student, school] = await Promise.all([
    Invoice.findOne({ _id: payment.invoiceId, schoolId: req.schoolId }),
    Student.findOne({ _id: payment.studentId, schoolId: req.schoolId }).populate(PERSON).select("studentId user"),
    School.findById(req.schoolId).select("schoolName schoolAddress phone logo"),
  ]);
  res.status(200).json({
    success: true,
    receipt: {
      ...presentPayment(payment), currency: invoice.currency, invoiceNumber: invoice.number,
      invoiceTotal: toMajor(invoice.totalMinor), invoiceBalance: toMajor(Math.max(invoice.totalMinor - invoice.amountPaidMinor, 0)),
      student: { code: student?.studentId, name: studentName(student) },
      school: { name: school.schoolName, address: school.schoolAddress, phone: school.phone, logo: school.logo },
    },
  });
});

// ---- reports -----------------------------------------------------------------------------------------

// @route GET /api/fees/reports/summary?academicYearId=   (admin)
// All figures come from the school's own invoices/payments (aggregations scoped to req.schoolId).
const getSummary = asyncHandler(async (req, res) => {
  const schoolId = new mongoose.Types.ObjectId(req.schoolId);
  const match = { schoolId, voidedAt: null };
  if (isId(req.query.academicYearId)) match.academicYearId = new mongoose.Types.ObjectId(req.query.academicYearId);
  const now = new Date();

  const [totals, byClass, byMonth, topOutstanding] = await Promise.all([
    Invoice.aggregate([
      { $match: match },
      { $group: {
        _id: null,
        invoiced: { $sum: "$totalMinor" }, collected: { $sum: "$amountPaidMinor" },
        outstanding: { $sum: { $subtract: ["$totalMinor", "$amountPaidMinor"] } },
        overdue: { $sum: { $cond: [{ $and: [{ $lt: ["$dueDate", now] }, { $gt: ["$totalMinor", "$amountPaidMinor"] }] }, { $subtract: ["$totalMinor", "$amountPaidMinor"] }, 0] } },
        count: { $sum: 1 },
        paid: { $sum: { $cond: [{ $gte: ["$amountPaidMinor", "$totalMinor"] }, 1, 0] } },
      } },
    ]),
    Invoice.aggregate([
      { $match: match },
      { $lookup: { from: "students", localField: "studentId", foreignField: "_id", as: "st" } },
      { $unwind: "$st" },
      { $group: { _id: "$st.class", invoiced: { $sum: "$totalMinor" }, collected: { $sum: "$amountPaidMinor" } } },
      { $lookup: { from: "classes", localField: "_id", foreignField: "_id", as: "cls" } },
      { $project: { _id: 0, classId: "$_id", name: { $ifNull: [{ $arrayElemAt: ["$cls.name", 0] }, "Unassigned"] }, invoiced: 1, collected: 1 } },
      { $sort: { name: 1 } },
    ]),
    FeePayment.aggregate([
      { $match: { schoolId, voidedAt: null, receivedAt: { $gte: new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth() - 11, 1)) } } },
      { $group: { _id: { $dateToString: { format: "%Y-%m", date: "$receivedAt" } }, collected: { $sum: "$amountMinor" } } },
      { $sort: { _id: 1 } },
    ]),
    Invoice.aggregate([
      { $match: { ...match, $expr: { $gt: ["$totalMinor", "$amountPaidMinor"] } } },
      { $project: { number: 1, studentId: 1, dueDate: 1, balance: { $subtract: ["$totalMinor", "$amountPaidMinor"] } } },
      { $sort: { balance: -1 } }, { $limit: 10 },
      { $lookup: { from: "students", localField: "studentId", foreignField: "_id", as: "st" } },
      { $lookup: { from: "users", localField: "st.user", foreignField: "_id", as: "u" } },
      { $project: { _id: 0, number: 1, dueDate: 1, balance: 1, name: { $concat: [{ $ifNull: [{ $arrayElemAt: ["$u.firstName", 0] }, ""] }, " ", { $ifNull: [{ $arrayElemAt: ["$u.lastName", 0] }, ""] }] } } },
    ]),
  ]);

  const t = totals[0] || { invoiced: 0, collected: 0, outstanding: 0, overdue: 0, count: 0, paid: 0 };
  res.status(200).json({
    success: true,
    currency: await schoolCurrency(req.schoolId),
    summary: {
      invoiced: toMajor(t.invoiced), collected: toMajor(t.collected), outstanding: toMajor(t.outstanding), overdue: toMajor(t.overdue),
      invoices: t.count, paidInvoices: t.paid,
      collectionRate: t.invoiced > 0 ? Math.round((t.collected / t.invoiced) * 1000) / 10 : null,
    },
    byClass: byClass.map((c) => ({ ...c, invoiced: toMajor(c.invoiced), collected: toMajor(c.collected) })),
    byMonth: byMonth.map((m) => ({ month: m._id, collected: toMajor(m.collected) })),
    topOutstanding: topOutstanding.map((o) => ({ ...o, balance: toMajor(o.balance) })),
  });
});

export {
  getStructures, createStructure, updateStructure, deleteStructure, generateInvoices, createInvoice, getInvoices, getInvoice,
  getMyInvoices, setDiscount, voidInvoice, recordPayment, voidPayment, getReceipt, getSummary,
};
