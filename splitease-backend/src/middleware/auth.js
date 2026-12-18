import jwt from "jsonwebtoken";

export function auth(req, res, next) {
  const header = req.headers.authorization;
  if (!header?.startsWith("Bearer "))
    return res.status(401).json({ message: "Missing token" });

  try {
    const payload = jwt.verify(header.split(" ")[1], process.env.JWT_ACCESS_SECRET);
    req.user = { id: payload.sub };
    next();
  } catch {
    res.status(401).json({ message: "Invalid or expired token" });
  }
}