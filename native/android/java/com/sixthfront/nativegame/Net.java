package com.sixthfront.nativegame;

import java.io.BufferedInputStream;
import java.io.ByteArrayOutputStream;
import java.io.DataInputStream;
import java.io.IOException;
import java.io.InputStream;
import java.io.OutputStream;
import java.net.HttpURLConnection;
import java.net.Socket;
import java.net.URI;
import java.net.URL;
import java.nio.charset.Charset;
import java.security.SecureRandom;
import java.util.List;
import java.util.Map;
import java.util.concurrent.ConcurrentHashMap;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;
import java.util.concurrent.LinkedBlockingQueue;

import javax.net.ssl.HttpsURLConnection;
import javax.net.ssl.SSLSocket;
import javax.net.ssl.SSLSocketFactory;

/** Requests and web sockets for the program. Every answer goes to Game.got from a thread of its own. */
final class Net {
    private static final Charset UTF8 = Charset.forName("UTF-8");
    private static final ExecutorService pool = Executors.newCachedThreadPool();
    private static final Map<Integer, Sock> socks = new ConcurrentHashMap<Integer, Sock>();

    private Net() { }

    static void http(final int ep, final int id, final String method, final String url, final String head, final byte[] body) {
        pool.execute(new Runnable() {
            @Override
            public void run() {
                HttpURLConnection c = null;
                try {
                    c = (HttpURLConnection) new URL(url).openConnection();
                    c.setConnectTimeout(20000);
                    c.setReadTimeout(60000);
                    c.setRequestMethod(method);
                    for (String l : head.split("\r\n")) {
                        int i = l.indexOf(':');
                        if (i > 0) c.setRequestProperty(l.substring(0, i).trim(), l.substring(i + 1).trim());
                    }
                    if (body != null) {
                        c.setDoOutput(true);
                        c.setFixedLengthStreamingMode(body.length);
                        OutputStream o = c.getOutputStream();
                        o.write(body);
                        o.close();
                    }
                    int status = c.getResponseCode();
                    StringBuilder h = new StringBuilder();
                    for (Map.Entry<String, List<String>> e : c.getHeaderFields().entrySet())
                        if (e.getKey() != null) for (String v : e.getValue()) h.append(e.getKey()).append(": ").append(v).append("\r\n");
                    InputStream in = status >= 400 ? c.getErrorStream() : c.getInputStream();
                    ByteArrayOutputStream out = new ByteArrayOutputStream();
                    if (in != null) {
                        byte[] b = new byte[16384];
                        int n;
                        while ((n = in.read(b)) > 0) out.write(b, 0, n);
                        in.close();
                    }
                    Game.got(ep, id, 1, status, h.toString(), out.toByteArray());
                } catch (Exception e) {
                    Game.got(ep, id, 2, 0, null, null);
                } finally {
                    if (c != null) c.disconnect();
                }
            }
        });
    }

    static void ws(int ep, int id, String url) {
        Sock s = new Sock(ep, id, url);
        socks.put(id, s);
        pool.execute(s);
    }

    static void send(int id, byte[] data, boolean text) {
        Sock s = socks.get(id);
        if (s != null) s.out.add(new Frame(text ? 1 : 2, data));
    }

    static void close(int id, int code) {
        Sock s = socks.remove(id);
        if (s != null) { s.closing = true; s.out.add(new Frame(8, new byte[] { (byte) (code >> 8), (byte) code })); }
    }

    static void reset() {
        for (Integer id : socks.keySet()) close(id, 1001);
    }

    private static final class Frame {
        final int op;
        final byte[] data;

        Frame(int op, byte[] data) { this.op = op; this.data = data; }
    }

    /** One web socket (RFC 6455): a thread reads, another writes what's in the queue */
    private static final class Sock implements Runnable {
        final int ep, id;
        final String url;
        final LinkedBlockingQueue<Frame> out = new LinkedBlockingQueue<Frame>();
        volatile boolean closing;
        private Socket sock;

        Sock(int ep, int id, String url) { this.ep = ep; this.id = id; this.url = url; }

        @Override
        public void run() {
            int code = 1006;
            Thread writer = null;
            try {
                URI u = new URI(url);
                boolean tls = "wss".equalsIgnoreCase(u.getScheme());
                int port = u.getPort() > 0 ? u.getPort() : tls ? 443 : 80;
                sock = new Socket();
                sock.connect(new java.net.InetSocketAddress(u.getHost(), port), 20000);
                sock.setTcpNoDelay(true);
                sock.setSoTimeout(20000);
                if (tls) {
                    SSLSocket t = (SSLSocket) ((SSLSocketFactory) SSLSocketFactory.getDefault()).createSocket(sock, u.getHost(), port, true);
                    sock = t;
                    t.startHandshake();
                    if (!HttpsURLConnection.getDefaultHostnameVerifier().verify(u.getHost(), t.getSession())) throw new IOException("the server's name is not its own");
                }
                byte[] k = new byte[16];
                new SecureRandom().nextBytes(k);
                String key = android.util.Base64.encodeToString(k, android.util.Base64.NO_WRAP);
                String path = (u.getRawPath() == null || u.getRawPath().isEmpty() ? "/" : u.getRawPath()) + (u.getRawQuery() == null ? "" : "?" + u.getRawQuery());
                String host = u.getPort() > 0 ? u.getHost() + ":" + port : u.getHost();
                final OutputStream o = sock.getOutputStream();
                o.write(("GET " + path + " HTTP/1.1\r\nHost: " + host + "\r\nUpgrade: websocket\r\nConnection: Upgrade\r\nSec-WebSocket-Key: " + key + "\r\nSec-WebSocket-Version: 13\r\n\r\n").getBytes(UTF8));
                o.flush();
                DataInputStream in = new DataInputStream(new BufferedInputStream(sock.getInputStream(), 65536));
                if (!line(in).contains(" 101")) throw new IOException("not a web socket");
                while (!line(in).isEmpty()) { /* the rest of the answer's head */ }
                sock.setSoTimeout(0);
                Game.got(ep, id, 3, 0, null, null);
                writer = new Thread(new Runnable() {
                    @Override
                    public void run() {
                        try {
                            for (;;) {
                                Frame f = out.take();
                                if (f.op < 0) return;
                                write(o, f);
                                if (f.op == 8) return;
                            }
                        } catch (Exception e) {
                            try { sock.close(); } catch (IOException q) { /* closed */ }
                        }
                    }
                });
                writer.start();
                code = read(in);
            } catch (Exception e) {
                // closed, or no connection
            }
            out.add(new Frame(-1, null));
            if (writer != null) try { writer.join(1000); } catch (InterruptedException e) { /* going */ }
            try { if (sock != null) sock.close(); } catch (IOException e) { /* closed */ }
            socks.remove(id);
            Game.got(ep, id, 6, closing ? 1000 : code, null, null);
        }

        private int read(DataInputStream in) throws IOException {
            ByteArrayOutputStream msg = new ByteArrayOutputStream();
            int kind = 1;
            for (;;) {
                int a = in.readUnsignedByte(), b = in.readUnsignedByte(), op = a & 15;
                long n = b & 127;
                if (n == 126) n = in.readUnsignedShort(); else if (n == 127) n = in.readLong();
                if (n < 0 || n > 64000000 || (b & 128) != 0) throw new IOException("a broken message");
                byte[] d = new byte[(int) n];
                in.readFully(d);
                if (op == 8) {
                    if (!closing) out.add(new Frame(8, d.length >= 2 ? new byte[] { d[0], d[1] } : new byte[0]));
                    return d.length >= 2 ? (d[0] & 255) << 8 | d[1] & 255 : 1005;
                }
                if (op == 9) { out.add(new Frame(10, d)); continue; }
                if (op == 10) continue;
                if (op != 0) { kind = op; msg.reset(); }
                msg.write(d);
                if ((a & 128) != 0) { Game.got(ep, id, kind == 1 ? 4 : 5, 0, null, msg.toByteArray()); msg.reset(); }
            }
        }

        private static final SecureRandom random = new SecureRandom();

        private static void write(OutputStream o, Frame f) throws IOException {
            int n = f.data.length, h = n < 126 ? 2 : n < 65536 ? 4 : 10;
            byte[] m = new byte[h + 4 + n], mask = new byte[4];
            m[0] = (byte) (128 | f.op);
            if (h == 2) m[1] = (byte) (128 | n);
            else if (h == 4) { m[1] = (byte) (128 | 126); m[2] = (byte) (n >> 8); m[3] = (byte) n; }
            else { m[1] = (byte) 255; for (int i = 0; i < 4; i++) m[6 + i] = (byte) (n >> (24 - 8 * i)); }
            random.nextBytes(mask);
            System.arraycopy(mask, 0, m, h, 4);
            for (int i = 0; i < n; i++) m[h + 4 + i] = (byte) (f.data[i] ^ mask[i & 3]);
            o.write(m);
            o.flush();
        }

        private static String line(DataInputStream in) throws IOException {
            StringBuilder s = new StringBuilder();
            int c;
            while ((c = in.readUnsignedByte()) != '\n') { if (c != '\r') s.append((char) c); if (s.length() > 8192) throw new IOException("too long"); }
            return s.toString();
        }
    }
}
