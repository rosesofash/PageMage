// Middleware = a function that runs BEFORE the route. This one answers "whose library is this?"
//
// Until login exists, every browser makes a random id (a UUID) the first time it visits, keeps it in
// localStorage, and sends it with every request in the "X-Guest-Id" header. We put it on
// `req.ownerId` so every route can use it. Later, login will set req.ownerId from the user instead,
// and none of the routes have to change.

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export function requireOwner(req, res, next) {
  const guestId = req.get("X-Guest-Id");
  if (!guestId || !UUID.test(guestId)) {
    return res.status(400).json({ error: "Send an X-Guest-Id header with a UUID (crypto.randomUUID() in the browser)." });
  }
  req.ownerId = `guest:${guestId}`;
  next();
}
