import express from "express";
const router = express.Router();
import {
  getStructures, createStructure, updateStructure, deleteStructure, generateInvoices, createInvoice, getInvoices, getInvoice,
  getMyInvoices, setDiscount, voidInvoice, recordPayment, voidPayment, getReceipt, getSummary,
} from "../controllers/feeController.js";
import { protect, authorize } from "../middleware/auth.js";
import { requireFeature } from "../middleware/subscription.js";

// School fees (Professional+ plans). Admin manages everything; a student can only read
// their own invoices and receipts (the controller checks ownership). Teachers and parents have no access.
router.use(protect, requireFeature("fees"));

router.get("/my/invoices", authorize("student"), getMyInvoices);
router.get("/invoices/:id", authorize("admin", "student"), getInvoice);
router.get("/payments/:id/receipt", authorize("admin", "student"), getReceipt);

router.use(authorize("admin"));
router.route("/structures").get(getStructures).post(createStructure);
router.route("/structures/:id").put(updateStructure).delete(deleteStructure);
router.post("/structures/:id/generate", generateInvoices);
router.route("/invoices").get(getInvoices).post(createInvoice);
router.put("/invoices/:id/discount", setDiscount);
router.post("/invoices/:id/void", voidInvoice);
router.post("/invoices/:id/payments", recordPayment);
router.post("/payments/:id/void", voidPayment);
router.get("/reports/summary", getSummary);

export default router;
