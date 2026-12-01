// Vercel Routing Middleware: shields everything under /portfolio behind a password.
// Set PORTFOLIO_PASSWORD in the Vercel project's environment variables.
// Note: this only runs on Vercel (or `vercel dev`), not with `astro dev`.

export const config = {
    matcher: ['/portfolio', '/portfolio/:path*'],
};

const LOGIN_PATH = '/portfolio/login';
const COOKIE_NAME = 'portfolio_auth';
const MAX_AGE = 60 * 60 * 24 * 30; // 30 days

async function tokenFor(password) {
    const data = new TextEncoder().encode(`portfolio:${password}`);
    const hash = await crypto.subtle.digest('SHA-256', data);
    return [...new Uint8Array(hash)].map((b) => b.toString(16).padStart(2, '0')).join('');
}

function readCookie(request, name) {
    const header = request.headers.get('cookie') || '';
    for (const part of header.split(';')) {
        const [key, ...rest] = part.trim().split('=');
        if (key === name) return rest.join('=');
    }
    return null;
}

function safeNext(value) {
    return typeof value === 'string' && value.startsWith('/portfolio/') && !value.startsWith('//')
        ? value
        : '/portfolio/dz-emc';
}

function redirect(url, status = 303, headers = {}) {
    return new Response(null, { status, headers: { Location: url, ...headers } });
}

export default async function middleware(request) {
    const password = process.env.PORTFOLIO_PASSWORD;
    if (!password) {
        return new Response('Portfolio is not configured.', { status: 503 });
    }

    const url = new URL(request.url);
    const path = url.pathname.replace(/\/+$/, '') || '/';
    const expected = await tokenFor(password);

    if (path === LOGIN_PATH) {
        if (request.method === 'POST') {
            const form = await request.formData();
            const next = safeNext(form.get('next'));
            if ((await tokenFor(String(form.get('password') ?? ''))) === expected) {
                return redirect(next, 303, {
                    'Set-Cookie': `${COOKIE_NAME}=${expected}; Path=/portfolio; Max-Age=${MAX_AGE}; HttpOnly; Secure; SameSite=Lax`,
                });
            }
            return redirect(`${LOGIN_PATH}?error=1&next=${encodeURIComponent(next)}`);
        }
        return; // show the static login page
    }

    if (readCookie(request, COOKIE_NAME) === expected) {
        return; // authenticated: continue to the page
    }

    return redirect(`${LOGIN_PATH}?next=${encodeURIComponent(safeNext(url.pathname))}`, 302);
}
