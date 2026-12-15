#!/usr/bin/env python3
"""합동 그리기 로컬 테스트용 데모 판을 만든다.

사용: python3 scripts/group-drawing-demo/seed.py [--api http://localhost:8090]

서버가 켜져 있어야 한다. 서버와 같은 JWT 키로 데모 사용자 1~10의 토큰을 만들어 판 3개를 만든다.
  four  4명이 모두 채운 판(경로 선 스타일 기본, 네온, 점선이 섞여 있다)
  ten   10명이 모두 채운 판(칸이 두 줄로 배치된다)
  mine  3명이 채웠고 사용자 1(앱에 로그인하는 사람)만 비어 있는 판. 칸 채우기를 해 볼 때 쓴다

JWT 키는 환경변수 APP_JWT_SECRET이나 backend/config/application.properties의 app.jwt-secret에서 읽는다.
키와 토큰은 로컬 서버용이다. 레포에 올리지 않는다. 설명: docs/ops/group-drawing-local-test.md
"""
import argparse
import base64
import hashlib
import hmac
import json
import os
import re
import sys
import time
import urllib.error
import urllib.request
from pathlib import Path

ROOT = Path(__file__).resolve().parents[2]
NAMES = ["서연", "민준", "하늘", "지응", "도윤", "수아", "현우", "지민", "예린", "태오"]
BACKGROUNDS = ["default-%d" % (i % 6 + 1) for i in range(10)]
# 경로 모양 4가지. 칸마다 돌려 쓴다
SHAPES = [[(0, 0), (.4, .3), (1, .2), (1.2, .9), (.6, 1.2), (0, .9), (0, .1)],
          [(0, .5), (.3, 0), (.9, .1), (1, .7), (.5, 1), (0, .8)],
          [(0, .3), (.5, 0), (1, .4), (.8, 1), (.2, .9), (.05, .35)],
          [(0, .6), (.3, .1), (.8, 0), (1, .5), (.6, .9), (.2, 1)]]


def jwt_secret() -> bytes:
    secret = os.environ.get("APP_JWT_SECRET")
    if not secret:
        config = ROOT / "backend/config/application.properties"
        found = re.search(r"^app\.jwt-secret=(\S+)", config.read_text(), re.M) if config.exists() else None
        if not found:
            sys.exit("JWT 키가 없습니다. APP_JWT_SECRET 환경변수나 backend/config/application.properties를 확인하세요")
        secret = found.group(1)
    return base64.b64decode(secret)


def token(key: bytes, account_id: int) -> str:
    def b64(data: bytes) -> bytes:
        return base64.urlsafe_b64encode(data).rstrip(b"=")
    now = int(time.time())
    head = b64(json.dumps({"alg": "HS256", "typ": "JWT"}).encode())
    body = b64(json.dumps({"sub": str(account_id), "iat": now, "exp": now + 86400 * 30}).encode())
    sign = b64(hmac.new(key, head + b"." + body, hashlib.sha256).digest())
    return (head + b"." + body + b"." + sign).decode()


def points(shape: int) -> list:
    out = []
    pts = SHAPES[shape]
    for a, b in zip(pts, pts[1:]):
        for t in range(25):
            out.append({"latitude": 37.5 + (a[1] + (b[1] - a[1]) * t / 25) * .02,
                        "longitude": 127 + (a[0] + (b[0] - a[0]) * t / 25) * .025})
    return out


class Api:
    def __init__(self, base: str, key: bytes):
        self.base = base.rstrip("/")
        self.tokens = {i: token(key, i) for i in range(1, 11)}

    def call(self, method: str, path: str, who: int, body=None):
        request = urllib.request.Request(
            self.base + path, method=method, data=json.dumps(body).encode() if body is not None else None,
            headers={"Authorization": "Bearer " + self.tokens[who], "Content-Type": "application/json"})
        try:
            return json.loads(urllib.request.urlopen(request).read() or b"null")
        except urllib.error.HTTPError as e:
            sys.exit(f"{method} {path} 실패 {e.code} {e.read().decode()[:200]}")
        except urllib.error.URLError as e:
            sys.exit(f"서버에 연결하지 못했습니다({self.base}). 서버를 먼저 켜세요. {e.reason}")

    def board(self, members: list, styles: list, filled: list) -> str:
        """members[0]이 만든 사람이다. filled에 있는 사람만 칸을 채운다(칸은 서버가 올린 순서대로 배정한다)."""
        board_id = self.call("POST", "/boards", members[0], {"layout": "ROWS_4"})["id"]
        for who in members[1:]:
            self.call("POST", f"/boards/{board_id}/join", who)
        started = int(time.time()) - 3 * 3600
        for order, who in enumerate(filled):
            self.call("PUT", f"/boards/{board_id}/cells/{order}", who, {
                "name": NAMES[who - 1], "background": BACKGROUNDS[order],
                "caption": "" if order % 3 else "오늘도 한 바퀴", "routeScale": 0.8,
                "showTime": True, "showPace": order % 2 == 0, "routeStyle": styles[order % len(styles)],
                "record": {"startedAt": started, "durationSeconds": 1700 + order * 100,
                           "distanceMeters": 3000 + order * 700, "points": points(order % 4)}})
        return board_id


def main() -> None:
    parser = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    parser.add_argument("--api", default="http://localhost:8090", help="서버 주소(기본 http://localhost:8090)")
    args = parser.parse_args()
    key = jwt_secret()
    api = Api(args.api, key)
    styles = ["plain", "neon", "dash"]
    boards = {
        "four": api.board([1, 2, 3, 4], styles, [1, 2, 3, 4]),
        "ten": api.board(list(range(1, 11)), styles, list(range(1, 11))),
        "mine": api.board([1, 2, 3, 4], styles, [2, 3, 4]),
    }
    print(json.dumps(boards, indent=2))
    print("\n# frontend/.env.local에 넣을 줄(사용자 1로 로그인한 것처럼 동작한다. 30일 뒤 만료)")
    print(f"EXPO_PUBLIC_DEMO_TOKEN={api.tokens[1]}")
    print("\n# 시뮬레이터에서 판 열기")
    for name, board_id in boards.items():
        print(f'xcrun simctl openurl booted "frontend://drawing/{board_id}"   # {name}')
    print(f'xcrun simctl openurl booted "frontend://drawing/pick?id={boards["mine"]}&slot=3"   # 칸 채우기(mine)')


if __name__ == "__main__":
    main()
