const target = 'http://localhost:2024';

export default {
  '/threads': { target, secure: false },
  '/runs': { target, secure: false },
  '/assistants': { target, secure: false },
  '/todos': {
    target,
    secure: false,
    // /todos is both an API path and a page: let page loads through to the Angular app.
    bypass: (req) => (req.headers.accept?.includes('text/html') ? '/index.html' : undefined),
  },
};
