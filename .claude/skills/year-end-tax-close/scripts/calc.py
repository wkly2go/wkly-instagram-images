"""세금 계산기 하나를 부름: calc.py <도구 이름> '<JSON>' · 이름 없이 부르면 목록"""
import asyncio
import json
import sys

from korean_tax_calc_mcp import server


async def main() -> None:
    if len(sys.argv) < 2:
        for t in await server.mcp.list_tools():
            print(t.name, "-", (t.description or "").strip().split("\n")[0][:90])
        return
    r = await server.mcp.call_tool(sys.argv[1], json.loads(sys.argv[2] if len(sys.argv) > 2 else "{}"))
    for c in getattr(r, "content", None) or []:
        print(getattr(c, "text", c))


asyncio.run(main())
