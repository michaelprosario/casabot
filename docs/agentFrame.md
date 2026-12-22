For the following scope, make sure to setup a n  angular project for agentFrame.


I'll ask you a few rounds of questions, starting with the basics: what the app is, who uses it, and the scope.

Got it: an Angular SPA that renders an AI agent's output as rich content (spoken text, images, YouTube, markdown). Next round is about how the content gets in and how it's shown.

Almost done. A few last details that affect how playback and hosting work.

That's enough to build from. Here's what I took away from your answers:

**The app:** an Angular single-page app (latest version, standalone components and signals) that runs on your machine and shows an AI agent's output one frame at a time.

**Input**

- A WebSocket stream: each new message becomes a new frame.
- You can also paste or upload JSON, so you can test before any agent is hooked up.
- Every message is one typed block, and each frame holds exactly one block.

**Block types for v1**

- `markdown`: shown as formatted text and read aloud automatically; an optional title is displayed as a heading but only the body text is spoken
- `image`
- `youtube`, plus other video hosts like Vimeo
- `audio`: a plain audio file
- `podcast`: an episode URL with a player

**Behavior**

- The app jumps to each new frame as it arrives.
- Prev/next buttons let you go back through earlier frames.
- New text frames are read aloud with the browser's built-in voice. Browsers block sound until you click once, so the app will start with a "Start session" button.

A message would look like this:

```json
{ "id": "123", "type": "youtube", "url": "https://youtu.be/...", "title": "Optional" }
```

- If you're on an older frame when a new one arrives, I'll show a "new frame" badge instead of pulling you away.
- I'll include a small Node mock server that sends sample blocks over the WebSocket, so you can test without a real agent.

