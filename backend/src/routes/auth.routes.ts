import { Prisma, type User } from "@prisma/client";
import bcrypt from "bcryptjs";
import { Router, type Request } from "express";
import { z } from "zod";
import { HELPER_ICON_MAX, SEALED_PREFIX } from "../../../shared/constants.js";
import { restRanges, settleRest } from "../../../shared/health.js";
import { isDev } from "../lib/devs.js";
import { HttpError } from "../lib/httpError.js";
import { removeAccountPhotos } from "../lib/photos.js";
import { LoginLimit } from "../lib/loginLimit.js";
import { prisma } from "../lib/prisma.js";
import { SESSION_COOKIE } from "../lib/sessions.js";
import { requireAuth, userId } from "../middleware/requireAuth.js";
import { credentials, settings } from "../schemas/account.js";
import { afterSettings, type CardSettings } from "../services/peopleRules.js";

// Rotate the session id on login so a pre-login cookie can't be reused.
function startSession(req: Request, userId: string): Promise<void> {
  return new Promise((resolve, reject) => {
    req.session.regenerate((err) => {
      if (err) return reject(err);
      req.session.userId = userId;
      req.session.save((saveErr) => (saveErr ? reject(saveErr) : resolve()));
    });
  });
}

/** What the app is told about the account: never the password hash. */
const publicUser = (user: User) => ({
  id: user.id,
  username: user.username,
  tickedTasks: user.tickedTasks,
  sortByDeadline: user.sortByDeadline,
  deadlineToday: user.deadlineToday,
  tutorialSeen: user.tutorialSeen,
  pointsCap: user.pointsCap,
  pointsOff: user.pointsOff,
  deleteOldDone: user.deleteOldDone,
  healthOff: user.healthOff,
  freezeOff: user.freezeOff,
  restDays: restRanges(user.restDays),
  peopleOff: user.peopleOff,
  shares: user.shares,
  cheersOff: user.cheersOff,
  breakEvery: user.breakEvery,
  boxFont: user.boxFont,
  notesFont: user.notesFont,
  notesTab: user.notesTab,
  newsTab: user.newsTab,
  statsTab: user.statsTab,
  calendarTab: user.calendarTab,
  profile: user.profile,
  taskBar: user.taskBar,
  boxColors: user.boxColors,
  boxColorEdit: user.boxColorEdit,
  ratingsOn: user.ratingsOn,
  deadlineTable: user.deadlineTable,
  notifications: user.notifications,
  notesKey: user.notesKey,
  isDev: isDev(user.username),
  // Whether the assistant's face is there, and when it changed (the picture itself comes from /me/helper-icon).
  helperIconAt: user.helperIconAt,
});

export const authRouter = Router();

/**
 * A new account's look (Settings › Theme and design, frontend/src/lib/backgrounds.ts): the green hills, which force the
 * dark theme whatever the OS says, with see-through boxes and task bars. The app fills in the rest of the profile.
 */
const NEW_ACCOUNT_LOOK = { background: "hills", bars: "clear", boxes: "clear" };

/** Wrong passwords, counted per username and address (see LoginLimit). */
const loginLimit = new LoginLimit();

authRouter.post("/signup", async (req, res) => {
  const { username, password } = credentials.parse(req.body);
  if (await prisma.user.findUnique({ where: { username } })) {
    throw new HttpError(409, "That username is taken");
  }
  // Every account starts with one list, so there is somewhere to put the first task, and with Donegeon's own look.
  const user = await prisma.user.create({
    data: {
      username,
      passwordHash: await bcrypt.hash(password, 12),
      lists: { create: { name: "List" } },
      profile: NEW_ACCOUNT_LOOK,
    },
  });
  await startSession(req, user.id);
  res.status(201).json({ user: publicUser(user) });
});

authRouter.post("/login", async (req, res) => {
  const parsed = credentials.safeParse(req.body);
  const tries = `${parsed.success ? parsed.data.username : ""}|${req.ip}`;
  const wait = loginLimit.waitFor(tries);
  if (wait > 0) throw new HttpError(429, `Too many wrong passwords. Try again in ${wait} minute${wait === 1 ? "" : "s"}`);
  const user = parsed.success
    ? await prisma.user.findUnique({ where: { username: parsed.data.username } })
    : null;
  if (!parsed.success || !user || !(await bcrypt.compare(parsed.data.password, user.passwordHash))) {
    loginLimit.failed(tries);
    throw new HttpError(401, "Wrong username or password");
  }
  loginLimit.succeeded(tries);
  await startSession(req, user.id);
  res.json({ user: publicUser(user) });
});

authRouter.post("/logout", (req, res, next) => {
  req.session.destroy((err) => {
    if (err) return next(err);
    res.clearCookie(SESSION_COOKIE);
    res.status(204).end();
  });
});

authRouter.get("/me", async (req, res) => {
  const id = req.session.userId;
  const user = id ? await prisma.user.findUnique({ where: { id } }) : null;
  if (!user) throw new HttpError(401, "Not logged in");
  res.json({ user: publicUser(user) });
});

/** What a change of settings does to the shares and the stored card; nothing if it touches neither (see afterSettings). */
async function cardChange(id: string, change: CardSettings): Promise<Prisma.UserUpdateInput> {
  if (change.peopleOff !== true && change.shares === undefined && change.healthOff !== true) return {};
  const before = await prisma.user.findUnique({ where: { id }, select: { shares: true, card: true, healthOff: true } });
  if (!before) return {};
  const { shares, card } = afterSettings(before, change);
  return { shares, card: card === null ? Prisma.DbNull : (card as Prisma.InputJsonObject) };
}

/** How many of the user's notes have a title or text sealed with their notes key, and how many of their photos are. */
const sealedNotes = async (id: string) =>
  (await prisma.note.count({ where: { userId: id, deletedAt: null, OR: [{ title: { startsWith: SEALED_PREFIX } }, { text: { startsWith: SEALED_PREFIX } }] } })) +
  (await prisma.photo.count({ where: { userId: id, sealed: true } }));

/**
 * The notes key set, changed or taken away. Another key (or none) only while no note is sealed with the one there: those
 * notes could never be read again.
 */
async function notesKeyChange(id: string, notesKey: z.infer<typeof settings>["notesKey"]): Promise<Prisma.UserUpdateInput> {
  if (notesKey === undefined) return {};
  const before = (await prisma.user.findUniqueOrThrow({ where: { id }, select: { notesKey: true } })).notesKey as { id?: string } | null;
  if (before && before.id !== notesKey?.id && (await sealedNotes(id)) > 0) {
    throw new HttpError(409, "Some notes are still encrypted with the key there: decrypt them first");
  }
  return { notesKey: notesKey ?? Prisma.DbNull };
}

// The account's own settings, from the user's page.
authRouter.patch("/me", requireAuth, async (req, res) => {
  const { profile, taskBar, boxColors, deadlineTable, notifications, restDays, notesKey, ...rest } = settings.parse(req.body);
  const before = restDays && (await prisma.user.findUniqueOrThrow({ where: { id: userId(req) }, select: { restDays: true } }));
  const data = {
    ...rest,
    ...(restDays && { restDays: settleRest(restRanges(before?.restDays), restDays, req.localDate) as unknown as Prisma.InputJsonArray }),
    ...(await cardChange(userId(req), rest)),
    ...(await notesKeyChange(userId(req), notesKey)),
    ...(profile !== undefined && { profile: profile ?? Prisma.DbNull }),
    ...(taskBar !== undefined && { taskBar: taskBar ?? Prisma.DbNull }),
    ...(boxColors !== undefined && { boxColors: boxColors ?? Prisma.DbNull }),
    ...(deadlineTable !== undefined && { deadlineTable: deadlineTable ?? Prisma.DbNull }),
    ...(notifications !== undefined && { notifications: notifications ?? Prisma.DbNull }),
    // Health switched (back) on: what was missed while it was off costs nothing (the settings send it only when switched).
    ...(rest.healthOff === false && { healthSince: req.localDate }),
    // The same for the streak freeze: days missed while it was off stay as they were (the streak broken).
    ...(rest.freezeOff === false && { freezeSince: req.localDate }),
  };
  res.json({ user: publicUser(await prisma.user.update({ where: { id: userId(req) }, data })) });
});

/** The assistant's face for its chip: a PNG, as a data URL. */
const helperIconInput = z.object({ icon: z.string().max(HELPER_ICON_MAX).regex(/^data:image\/png;base64,[A-Za-z0-9+/]+={0,2}$/, "A PNG is needed") });

// The face the user's assistant (JacksonBot) shows on the tasks it changes, sent by its app. Only this account sees it.
authRouter.put("/me/helper-icon", requireAuth, async (req, res) => {
  const { icon } = helperIconInput.parse(req.body);
  await prisma.user.update({ where: { id: userId(req) }, data: { helperIcon: icon, helperIconAt: new Date() } });
  res.status(204).end();
});

authRouter.delete("/me/helper-icon", requireAuth, async (req, res) => {
  await prisma.user.update({ where: { id: userId(req) }, data: { helperIcon: null, helperIconAt: null } });
  res.status(204).end();
});

// The face as a picture, for the chip's <img>; the address changes with helperIconAt, so it can be kept a day.
authRouter.get("/me/helper-icon", requireAuth, async (req, res) => {
  const user = await prisma.user.findUnique({ where: { id: userId(req) }, select: { helperIcon: true } });
  if (!user?.helperIcon) throw new HttpError(404, "No face sent yet");
  res.set("Content-Type", "image/png").set("Cache-Control", "private, max-age=86400");
  res.send(Buffer.from(user.helperIcon.slice(user.helperIcon.indexOf(",") + 1), "base64"));
});

// Deletes the account and everything in it, for good. `confirm` is what the user typed to say they mean it.
authRouter.delete("/me", requireAuth, async (req, res, next) => {
  const { confirm } = z.object({ confirm: z.string() }).parse(req.body);
  const id = userId(req);
  const user = await prisma.user.findUnique({ where: { id } });
  if (!user) throw new HttpError(401, "Not logged in");
  if (confirm.trim().toLowerCase() !== `donegeon/${user.username}`) {
    throw new HttpError(400, `Type donegeon/${user.username} to delete your account`);
  }
  // The photos' bytes are kept outside the database: taken out first (their rows go with the account).
  await removeAccountPhotos(id);
  await prisma.$transaction([
    // Everything the account owns goes with it (onDelete: Cascade).
    prisma.user.delete({ where: { id } }),
    // Its sessions on other devices too, so none is left logged in to an account that is gone.
    prisma.$executeRaw`DELETE FROM "session" WHERE sess->>'userId' = ${id}`,
  ]);
  req.session.destroy((err) => {
    if (err) return next(err);
    res.clearCookie(SESSION_COOKIE);
    res.status(204).end();
  });
});
