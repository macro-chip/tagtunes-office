// Sends a message to the office music channel through a Slack incoming webhook (SLACK_ALERT_WEBHOOK_URL).
// Without the setting, alerts are only written to the history log and shown in the host's player.
export async function sendAlert(text: string): Promise<boolean> {
  const url = process.env.SLACK_ALERT_WEBHOOK_URL;
  if (!url || !url.startsWith("https://hooks.slack.com/")) return false;
  try {
    const res = await fetch(url, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ text }) });
    return res.ok;
  } catch {
    return false;
  }
}
