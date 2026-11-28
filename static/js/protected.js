/*
 * 加密文章解锁脚本
 * 与 scripts/protect.mjs 配对：读取同目录下的 protected-content.plb，
 * 用 PBKDF2-HMAC-SHA256 + AES-256-GCM 在浏览器本地解密，再用 blob: URL 还原图片等资源。
 */
(function () {
    "use strict";

    var AAD_PREFIX = "hugo-protected:v1:";

    function b64ToBytes(b64) {
        var bin = atob(b64);
        var out = new Uint8Array(bin.length);
        for (var i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i);
        return out;
    }

    function u32(bytes, offset) {
        return (bytes[offset] << 24) | (bytes[offset + 1] << 16) | (bytes[offset + 2] << 8) | bytes[offset + 3];
    }

    function parsePayload(buffer) {
        var bytes = new Uint8Array(buffer);
        var magic = String.fromCharCode(bytes[0], bytes[1], bytes[2], bytes[3]);
        if (magic !== "PLB1") throw new Error("不是有效的加密载荷");
        var headerLength = u32(bytes, 4);
        var headerJson = new TextDecoder().decode(bytes.subarray(8, 8 + headerLength));
        var header = JSON.parse(headerJson);
        return { header: header, ciphertext: bytes.subarray(8 + headerLength) };
    }

    async function deriveKey(password, salt, iterations) {
        var baseKey = await crypto.subtle.importKey(
            "raw", new TextEncoder().encode(password), "PBKDF2", false, ["deriveKey"]
        );
        return crypto.subtle.deriveKey(
            { name: "PBKDF2", salt: salt, iterations: iterations, hash: "SHA-256" },
            baseKey,
            { name: "AES-GCM", length: 256 },
            false,
            ["decrypt"]
        );
    }

    function unpack(plain) {
        var manifestLength = u32(plain, 0);
        var manifest = JSON.parse(new TextDecoder().decode(plain.subarray(4, 4 + manifestLength)));
        var dataStart = 4 + manifestLength;
        var html = new TextDecoder().decode(
            plain.subarray(dataStart + manifest.html.offset, dataStart + manifest.html.offset + manifest.html.length)
        );
        var files = {};
        (manifest.files || []).forEach(function (file) {
            files[file.name] = new Blob(
                [plain.subarray(dataStart + file.offset, dataStart + file.offset + file.length)],
                { type: file.mime || "application/octet-stream" }
            );
        });
        return { html: html, files: files };
    }

    function normalizeRef(value, route) {
        if (!value) return null;
        var path = value.split("#")[0].split("?")[0];
        if (!path) return null;
        if (path.indexOf("/") === 0) {
            if (path.indexOf(route) === 0) return path.slice(route.length);
            return null;
        }
        return path.replace(/^\.\//, "");
    }

    function mountHtml(html, blobUrls, route, container) {
        var holder = document.createElement("div");
        holder.innerHTML = html;

        var selectors = ["img", "source", "video", "audio", "a", "object", "embed"];
        selectors.forEach(function (selector) {
            holder.querySelectorAll(selector).forEach(function (el) {
                ["src", "href", "poster", "data"].forEach(function (attr) {
                    var value = el.getAttribute(attr);
                    var name = normalizeRef(value, route);
                    if (name && blobUrls[name]) el.setAttribute(attr, blobUrls[name]);
                });
                var srcset = el.getAttribute("srcset");
                if (srcset) {
                    var rewritten = srcset.split(",").map(function (part) {
                        var bits = part.trim().split(/\s+/);
                        var name = normalizeRef(bits[0], route);
                        if (name && blobUrls[name]) bits[0] = blobUrls[name];
                        return bits.join(" ");
                    }).join(", ");
                    el.setAttribute("srcset", rewritten);
                }
            });
        });

        container.innerHTML = "";
        while (holder.firstChild) container.appendChild(holder.firstChild);
    }

    function init() {
        var shell = document.getElementById("protected-shell");
        if (!shell) return;
        if (shell.getAttribute("data-state") === "plain") return;

        var form = document.getElementById("protected-form");
        var input = document.getElementById("protected-password");
        var submit = document.getElementById("protected-submit");
        var status = document.getElementById("protected-status");
        var content = document.getElementById("protected-content");
        var route = shell.getAttribute("data-route") || "";
        var payloadUrl = shell.getAttribute("data-payload") || "protected-content.plb";
        var payloadPromise = null;

        function loadPayload() {
            if (!payloadPromise) {
                payloadPromise = fetch(payloadUrl, { credentials: "same-origin" }).then(function (res) {
                    if (!res.ok) throw new Error("无法下载加密内容（" + res.status + "）");
                    return res.arrayBuffer();
                });
            }
            return payloadPromise;
        }

        function setStatus(text, isError) {
            status.textContent = text || "";
            status.classList.toggle("is-error", !!isError);
        }

        async function unlock(password) {
            submit.disabled = true;
            setStatus("正在解密…");
            try {
                var payload = await loadPayload();
                var parsed = parsePayload(payload);
                var header = parsed.header;

                if (header.route && header.route !== route) {
                    throw new Error("加密内容与当前页面不匹配");
                }

                var key = await deriveKey(password, b64ToBytes(header.salt), header.iterations || 310000);
                var plainBuffer;
                try {
                    plainBuffer = await crypto.subtle.decrypt(
                        { name: "AES-GCM", iv: b64ToBytes(header.iv), additionalData: new TextEncoder().encode(AAD_PREFIX + (header.route || route)) },
                        key,
                        parsed.ciphertext
                    );
                } catch (err) {
                    throw new Error("密码不正确");
                }

                var unpacked = unpack(new Uint8Array(plainBuffer));
                var blobUrls = {};
                Object.keys(unpacked.files).forEach(function (name) {
                    blobUrls[name] = URL.createObjectURL(unpacked.files[name]);
                });

                mountHtml(unpacked.html, blobUrls, header.route || route, content);
                content.hidden = false;
                shell.setAttribute("data-state", "unlocked");
                form.hidden = true;
                setStatus("");
                content.scrollIntoView({ behavior: "smooth", block: "start" });
                document.dispatchEvent(new CustomEvent("protected:unlocked", { detail: { shell: shell } }));
            } catch (err) {
                setStatus(err && err.message ? err.message : "解锁失败", true);
                submit.disabled = false;
                input.select();
            }
        }

        form.addEventListener("submit", function (event) {
            event.preventDefault();
            var password = input.value;
            if (!password) {
                setStatus("请输入密码", true);
                return;
            }
            unlock(password);
        });
    }

    if (document.readyState === "loading") {
        document.addEventListener("DOMContentLoaded", init);
    } else {
        init();
    }
})();
