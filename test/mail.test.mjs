// node test/mail.test.mjs — Gmail SMTP sending against a fake server (no network).
import assert from "node:assert/strict";
import { EventEmitter } from "node:events";
const { sendEnquiryMail, buildMessage, mailMode, recipients, isEmail } = await import("../api/_mail.js");

// A fake SMTP server speaking the replies Gmail gives.
function fakeServer({ authCode = 235, rcptCode = 250 } = {}) {
  const log = [];
  let inData = false, data = "";
  const sock = new EventEmitter();
  const say = (s) => setImmediate(() => sock.emit("data", Buffer.from(s)));
  sock.write = (chunk) => {
    const s = String(chunk);
    if (inData) {
      data += s;
      if (data.endsWith("\r\n.\r\n")) { inData = false; log.push({ data }); say("250 2.0.0 OK queued\r\n"); }
      return true;
    }
    log.push(s.trimEnd());
    if (s.startsWith("EHLO")) say("250-smtp.gmail.com at your service\r\n250-SIZE 35882577\r\n250 AUTH LOGIN PLAIN\r\n");
    else if (s.startsWith("AUTH PLAIN")) say(authCode === 235 ? "235 2.7.0 Accepted\r\n" : "535-5.7.8 Username and Password not accepted.\r\n535 5.7.8 Learn more\r\n");
    else if (s.startsWith("MAIL FROM")) say("250 2.1.0 OK\r\n");
    else if (s.startsWith("RCPT TO")) say(`${rcptCode} 2.1.5 OK\r\n`);
    else if (s.startsWith("DATA")) { inData = true; data = ""; say("354 Go ahead\r\n"); }
    else if (s.startsWith("QUIT")) say("221 2.0.0 closing\r\n");
    return true;
  };
  sock.end = () => {};
  let opened;
  const connect = (o) => { opened = o; say("220 smtp.gmail.com ESMTP ready\r\n"); return sock; };
  return { connect, log, get opened() { return opened; } };
}

const env = { GMAIL_USER: "davos@gmail.com", GMAIL_APP_PASSWORD: "abcd efgh ijkl mnop", ENQUIRY_EMAIL: "davos@gmail.com, bad address" };
assert.equal(mailMode(env), "gmail"); assert.equal(mailMode({ RESEND_API_KEY: "x" }), "resend"); assert.equal(mailMode({}), null);
assert.deepEqual(recipients(env), ["davos@gmail.com"], "invalid recipients dropped");
assert.ok(!isEmail("a@b.com\r\nBcc: x@y.com"), "no header injection through addresses");

let s = fakeServer();
const via = await sendEnquiryMail(
  { subject: "Booking: DQ189DP from Zoë\r\nBcc: evil@x.com", text: "Line\n.dot line", html: "<p>Hi</p>", replyTo: "ben@example.com" },
  { env, connect: s.connect }
);
assert.equal(via, "gmail");
assert.deepEqual(s.opened, { host: "smtp.gmail.com", port: 465 });
const auth = s.log.find((l) => typeof l === "string" && l.startsWith("AUTH PLAIN"));
assert.equal(Buffer.from(auth.split(" ")[2], "base64").toString(), "\0davos@gmail.com\0abcdefghijklmnop", "app password without spaces");
assert.ok(s.log.includes("MAIL FROM:<davos@gmail.com>") && s.log.includes("RCPT TO:<davos@gmail.com>"));
const msg = s.log.find((l) => l.data).data;
assert.match(msg, /^From: "?SwissProperty enquiries"? <davos@gmail\.com>\r\n/m);
assert.match(msg, /^Reply-To: <ben@example\.com>\r\n/m);
assert.match(msg, /^Subject: =\?UTF-8\?B\?/m, "non-ASCII subject encoded");
assert.ok(!/^Bcc:/im.test(msg), "no injected header");
assert.ok(msg.endsWith("\r\n.\r\n"));
assert.ok(s.log.includes("QUIT"));

// Reply-To is left out when the visitor's email isn't valid.
assert.ok(!/Reply-To/.test(buildMessage({ from: "a@gmail.com", to: ["a@gmail.com"], replyTo: "x\r\ny", subject: "s", text: "t", html: "h" })));

// Wrong app password: the error says so (the enquiry itself is saved earlier by the caller).
s = fakeServer({ authCode: 535 });
await assert.rejects(sendEnquiryMail({ subject: "s", text: "t", html: "h" }, { env, connect: s.connect }), /SMTP 535/);
assert.equal(await sendEnquiryMail({ subject: "s", text: "t", html: "h" }, { env: {} }), null, "no sender set: nothing sent");
console.log("All mail rules pass.");
