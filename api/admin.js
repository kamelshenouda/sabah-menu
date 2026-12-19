// Approving shared ideas. Every request needs the X-Admin-Key header to match ADMIN_KEY.
// GET  /api/admin → { pending, approved }
// POST /api/admin → { id, action: "approve" | "reject" | "remove" }
import {
  cors, fail, isAdmin, loadIdeas, loadApproved, saveApprovedIndex, saveIdea, removeIdea, publicIdea, publicBase,
} from "./_lib.js";

export default async function handler(req, res) {
  if (cors(req, res)) return;
  if (!process.env.ADMIN_KEY) return fail(res, 503, "admin_not_configured");
  if (!isAdmin(req)) return fail(res, 401, "wrong_key");

  const [pending, approved] = await Promise.all([loadIdeas("pending"), loadApproved()]);

  if (req.method === "GET") {
    return res.status(200).json({ ok: true, pending: pending.map(publicIdea), approved: approved.map(publicIdea) });
  }
  if (req.method !== "POST") return fail(res, 405, "method_not_allowed");

  const { id, action } = typeof req.body === "object" && req.body ? req.body : {};
  if (action === "approve" || action === "reject") {
    const idea = pending.find((i) => i.id === id);
    if (!idea) return fail(res, 404, "not_found");
    if (action === "approve") {
      const { _blob, ...rest } = idea;
      const done = { ...rest, status: "approved", approvedAt: new Date().toISOString() };
      await saveIdea(done);
      const url = await approvedFileUrl(approved, done.id);
      const next = [{ ...done, _blob: url }, ...approved.filter((i) => i.id !== done.id)];
      await saveApprovedIndex(next.sort((a, b) => b.createdAt.localeCompare(a.createdAt)));
    }
    await removeIdea(idea, { keepCover: action === "approve" });
    return res.status(200).json({ ok: true });
  }
  if (action === "remove") {
    const idea = approved.find((i) => i.id === id);
    if (!idea) return fail(res, 404, "not_found");
    await removeIdea(idea);
    await saveApprovedIndex(approved.filter((i) => i.id !== id));
    return res.status(200).json({ ok: true });
  }
  return fail(res, 400, "unknown_action");
}

// The approved idea's own file address, needed later to remove it.
async function approvedFileUrl(approved, id) {
  const base = publicBase();
  if (base) return `${base}/ideas/approved/${id}.json`;
  const fresh = await loadIdeas("approved");
  return fresh.find((i) => i.id === id)?._blob;
}
