"use client";
import Link from "next/link";
import { useEffect, useState, type FormEvent } from "react";
import { useRouter } from "next/navigation";

type Event = {
  id: string;
  kind: string;
  action: string;
  full_name: string;
  occurred_at: string;
};
export function Activity({ repo }: { repo?: string }) {
  const [events, setEvents] = useState<Event[]>([]);
  const [status, setStatus] = useState("Connecting…");
  useEffect(() => {
    const stream = new EventSource(
      "/api/events" + (repo ? "?repo=" + repo : ""),
    );
    stream.onopen = () => setStatus("Connected");
    stream.onerror = () => setStatus("Reconnecting…");
    stream.onmessage = (message) => {
      const event = JSON.parse(message.data) as Event;
      setEvents((items) =>
        items.some((item) => item.id === event.id)
          ? items
          : [event, ...items].slice(0, 15),
      );
    };
    return () => stream.close();
  }, [repo]);
  return (
    <section className="panel">
      <div className="section-heading">
        <h2>Recent activity</h2>
        <span>{status}</span>
      </div>
      {events.length ? (
        <ul className="rows">
          {events.map((event) => (
            <li key={event.id}>
              <span>
                {event.full_name} · {event.kind.replaceAll("_", " ")}{" "}
                {event.action}
              </span>
              <time dateTime={event.occurred_at}>
                {new Date(event.occurred_at).toLocaleString()}
              </time>
            </li>
          ))}
        </ul>
      ) : (
        <p>
          New stars, forks, releases, issues and pull requests will appear here.
        </p>
      )}
    </section>
  );
}

export function RepoActions({
  id,
  publicId,
  verificationId,
  verificationStatus,
  verificationReady,
}: {
  id: string;
  publicId: string | null;
  verificationId: string | null;
  verificationStatus: string | null;
  verificationReady: boolean;
}) {
  const router = useRouter();
  const [message, setMessage] = useState("");
  const [busy, setBusy] = useState(false);
  async function change(action: "share" | "sync" | "verification") {
    setBusy(true);
    try {
      const response = await fetch("/api/repos/" + id, {
        method: "PATCH",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({
          action,
          enabled: action === "verification" ? !verificationId : !publicId,
        }),
      });
      if (!response.ok) throw new Error();
      setMessage(
        action === "sync"
          ? "Sync requested. Refresh for the latest results."
          : action === "verification"
            ? verificationId
              ? "Verified Stars disabled."
              : "Verified Stars scan requested."
            : publicId
              ? "Public page disabled."
              : "Public page enabled.",
      );
      router.refresh();
    } catch {
      setMessage("The change failed. Try again.");
    } finally {
      setBusy(false);
    }
  }
  return (
    <section className="panel">
      <h2>Repository settings</h2>
      <p>
        Sharing publishes the repository name, daily totals and period
        comparisons. Badges may stay cached for up to a minute after sharing is
        disabled.
      </p>
      <div className="actions">
        <button disabled={busy} onClick={() => change("share")}>
          {publicId ? "Disable public page" : "Enable public page"}
        </button>
        <button disabled={busy} onClick={() => change("sync")}>
          Request sync
        </button>
        {publicId && (
          <>
            <a href={`/share/${publicId}`}>View public page</a>
            <a href={`/api/public/${publicId}/badge.svg`}>Badge SVG</a>
          </>
        )}
      </div>
      <h3>Verified Stars</h3>
      <p>
        Opt in to publish an aggregate estimate for this public repository.{" "}
        <Link href="/verified">Read the methodology</Link>.
      </p>
      <div className="actions">
        <button disabled={busy} onClick={() => change("verification")}>
          {verificationId ? "Disable Verified Stars" : "Enable Verified Stars"}
        </button>
        {verificationReady && verificationId && (
          <>
            <a href={`/verified/${verificationId}`}>View star report</a>
            <a href={`/verified/${verificationId}/badge.svg`}>
              Verified Stars badge
            </a>
          </>
        )}
      </div>
      {verificationStatus && <p>{verificationStatus}</p>}
      <p className="hint" role="status">
        {message}
      </p>
    </section>
  );
}

export function AccountSettings({ email }: { email: string | null }) {
  const router = useRouter();
  const [message, setMessage] = useState("");
  const [token, setToken] = useState("");
  async function save(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const email = String(new FormData(event.currentTarget).get("email") ?? "");
    try {
      const response = await fetch("/api/account", {
        method: "PATCH",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ email: email || null }),
      });
      setMessage(
        response.ok
          ? "Email preferences saved."
          : "Email preferences could not be saved.",
      );
    } catch {
      setMessage("Email preferences could not be saved.");
    }
  }
  async function mobile() {
    try {
      const response = await fetch("/api/mobile-session", { method: "POST" });
      if (!response.ok) throw new Error();
      setToken((await response.json()).token);
      setMessage("Android access token created.");
    } catch {
      setMessage("Android access token could not be created.");
    }
  }
  async function remove() {
    if (
      !window.confirm("Delete your account and all archived repository data?")
    )
      return;
    try {
      const response = await fetch("/api/account", { method: "DELETE" });
      if (!response.ok) throw new Error();
      router.replace("/");
      router.refresh();
    } catch {
      setMessage("Account deletion failed. Try again.");
    }
  }
  return (
    <section className="panel">
      <h2>Account settings</h2>
      <form className="actions" onSubmit={save}>
        <label>
          Digest and spike email{" "}
          <input name="email" type="email" defaultValue={email ?? ""} />
        </label>
        <button>Save email</button>
      </form>
      <div className="actions">
        <button onClick={mobile}>Create Android access token</button>
        <button className="danger" onClick={remove}>
          Delete account
        </button>
      </div>
      {token && (
        <label>
          Android access token <input readOnly value={token} />
        </label>
      )}
      <p className="hint" role="status">
        {message}
      </p>
    </section>
  );
}
