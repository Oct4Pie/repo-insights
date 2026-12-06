import nodemailer from "nodemailer";
import { SignJWT, importPKCS8 } from "jose";
import { z } from "zod";
import { directPool } from "./db";
import { required } from "./github";

export async function sendAlerts() {
  const lock = await directPool().connect();
  try {
    const {
      rows: [guard],
    } = await lock.query("SELECT pg_try_advisory_lock(921309) AS acquired");
    if (!guard.acquired) return;
    await lock.query(
      `WITH yesterday AS (SELECT (now() AT TIME ZONE 'UTC')::date-1 AS day),
      signals AS (SELECT repo_id, y.day, max(t.count) FILTER (WHERE t.day=y.day) AS latest,
        avg(t.count) FILTER (WHERE t.day<y.day) AS baseline,
        count(*) FILTER (WHERE t.day<y.day) AS samples
        FROM yesterday y JOIN traffic t ON t.day BETWEEN y.day-7 AND y.day AND t.kind='views'
        GROUP BY repo_id,y.day)
      INSERT INTO alerts(repo_id,day,kind,message)
      SELECT s.repo_id,s.day,'spike',r.full_name || ' had ' || latest || ' views on ' || s.day
      FROM signals s JOIN repositories r ON r.id=s.repo_id
      WHERE r.available AND samples>=7 AND latest>=20 AND latest>=baseline*$1
      ON CONFLICT DO NOTHING`,
      [Number(process.env.SPIKE_MULTIPLIER ?? 2)],
    );
    await lock.query(`WITH weeks AS (SELECT date_trunc('week',now() AT TIME ZONE 'UTC')::date AS start)
      INSERT INTO alerts(repo_id,day,kind,message)
      SELECT r.id,w.start,'digest',r.full_name || ' received ' || sum(t.count) || ' views last week'
      FROM repositories r CROSS JOIN weeks w JOIN traffic t ON t.repo_id=r.id
        AND t.kind='views' AND t.day>=w.start-7 AND t.day<w.start
      WHERE r.available GROUP BY r.id,w.start ON CONFLICT DO NOTHING`);

    if (process.env.SMTP_URL) {
      const mail = nodemailer.createTransport(process.env.SMTP_URL);
      const { rows } =
        await lock.query(`SELECT a.repo_id,a.day,a.kind,a.message,u.email FROM alerts a
        JOIN repositories r ON r.id=a.repo_id JOIN accounts u ON u.id=r.account_id
        WHERE r.available AND a.email_sent_at IS NULL AND u.email IS NOT NULL AND a.day>=current_date-7 LIMIT 100`);
      for (const row of rows) {
        await mail.sendMail({
          from: required("MAIL_FROM"),
          to: row.email,
          subject: `Repo Insights · ${row.kind}`,
          text: row.message,
        });
        await lock.query(
          "UPDATE alerts SET email_sent_at=now() WHERE repo_id=$1 AND day=$2 AND kind=$3",
          [row.repo_id, row.day, row.kind],
        );
      }
    }
    if (process.env.FCM_PROJECT_ID) {
      const { rows } =
        await lock.query(`SELECT a.repo_id,a.day,a.message,array_agg(d.token) AS tokens FROM alerts a
        JOIN repositories r ON r.id=a.repo_id JOIN devices d ON d.account_id=r.account_id
        WHERE r.available AND a.push_sent_at IS NULL AND a.kind='spike' AND a.day>=current_date-1
        GROUP BY a.repo_id,a.day,a.message LIMIT 100`);
      if (!rows.length) return;
      const token = await fcmAccessToken();
      for (const row of rows) {
        for (const device of row.tokens as string[]) {
          const response = await fetch(
            `https://fcm.googleapis.com/v1/projects/${encodeURIComponent(required("FCM_PROJECT_ID"))}/messages:send`,
            {
              method: "POST",
              signal: AbortSignal.timeout(15_000),
              headers: {
                authorization: `Bearer ${token}`,
                "content-type": "application/json",
              },
              body: JSON.stringify({
                message: {
                  token: device,
                  notification: { title: "Traffic spike", body: row.message },
                },
              }),
            },
          );
          if (response.status === 404)
            await lock.query("DELETE FROM devices WHERE token=$1", [device]);
          else if (!response.ok)
            throw new Error(`FCM returned ${response.status}`);
        }
        await lock.query(
          "UPDATE alerts SET push_sent_at=now() WHERE repo_id=$1 AND day=$2 AND kind='spike'",
          [row.repo_id, row.day],
        );
      }
    }
  } finally {
    try {
      await lock.query("SELECT pg_advisory_unlock(921309)");
      lock.release();
    } catch {
      lock.release(true);
    }
  }
}

async function fcmAccessToken() {
  const endpoint = "https://oauth2.googleapis.com/token";
  const key = await importPKCS8(
    required("FCM_PRIVATE_KEY").replaceAll("\\n", "\n"),
    "RS256",
  );
  const assertion = await new SignJWT({
    scope: "https://www.googleapis.com/auth/firebase.messaging",
  })
    .setProtectedHeader({ alg: "RS256" })
    .setIssuer(required("FCM_CLIENT_EMAIL"))
    .setAudience(endpoint)
    .setIssuedAt()
    .setExpirationTime("5m")
    .sign(key);
  const response = await fetch(endpoint, {
    method: "POST",
    signal: AbortSignal.timeout(15_000),
    body: new URLSearchParams({
      grant_type: "urn:ietf:params:oauth:grant-type:jwt-bearer",
      assertion,
    }),
  });
  if (!response.ok)
    throw new Error(`Google token endpoint returned ${response.status}`);
  return z.object({ access_token: z.string() }).parse(await response.json())
    .access_token;
}
