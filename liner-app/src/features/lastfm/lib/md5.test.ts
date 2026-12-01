import { describe, expect, it } from "vitest";
import { md5 } from "./md5";
import { apiSig } from "./lastfmApi";

// RFC 1321 test vectors plus the UTF-8 case Last.fm signatures hit when
// track titles contain non-ASCII characters
describe("md5", () => {
  it("matches the RFC 1321 vectors", () => {
    expect(md5("")).toBe("d41d8cd98f00b204e9800998ecf8427e");
    expect(md5("a")).toBe("0cc175b9c0f1b6a831c399e269772661");
    expect(md5("abc")).toBe("900150983cd24fb0d6963f7d28e17f72");
    expect(md5("message digest")).toBe("f96b697d7cb7938d525a2f31aaf161d0");
    expect(md5("abcdefghijklmnopqrstuvwxyz")).toBe(
      "c3fcd3d76192e4007dfb496cca67e13b",
    );
    expect(
      md5("ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789"),
    ).toBe("d174ab98d277d9f5a5611c2c9f419d9f");
    expect(
      md5(
        "12345678901234567890123456789012345678901234567890123456789012345678901234567890",
      ),
    ).toBe("57edf4a22be3c955ac49da2e2107b67a");
  });

  it("hashes multi-byte UTF-8 like the reference implementations", () => {
    expect(md5("привет")).toBe("608333adc72f545078ede3aad71bfe74");
    expect(md5("日本語のテスト")).toBe("4e077d11f832d51247e327d311e8563b");
  });
});

describe("apiSig", () => {
  // ground truth computed with the documented Last.fm recipe:
  // md5("api_keyKEYmethodauth.gettokentokenTOKENSECRET" + secret)
  // (every parameter contributes "key" + "value" — so token contributes
  // "tokenTOKEN", and format contributes nothing)
  it("sorts keys, excludes format, appends the secret", () => {
    const sig = apiSig(
      {
        format: "json",
        token: "TOKEN",
        api_key: "KEY",
        method: "auth.gettoken",
      },
      "SECRET",
    );
    expect(sig).toBe(
      md5("api_keyKEYmethodauth.gettokentokenTOKENSECRET"),
    );
  });
});
