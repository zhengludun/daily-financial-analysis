#!/usr/bin/env python3
"""把网页版工作台转换成 Electron 桌面版页面。

输入：../OKX写稿工作台.html（由 build_wb4.py 生成）
输出：app/index.html（localStorage 走桌面存储桥，浏览器环境自动降级）
"""
import os
import sys

HERE = os.path.dirname(os.path.abspath(__file__))
ROOT = os.path.dirname(HERE)
SRC = os.path.join(os.path.dirname(ROOT), "OKX写稿工作台.html")
DST = os.path.join(ROOT, "app", "index.html")

BRIDGE = """<script>
(function(){
  var hasBridge = !!(window.okxBridge && window.okxBridge.storeGet);
  var raw = window['localStorage'];
  window.LS = {
    getItem: function(k){ if(hasBridge){ try{ return window.okxBridge.storeGet(k); }catch(e){ return null; } } try{ return raw.getItem(k); }catch(e){ return null; } },
    setItem: function(k,v){ if(hasBridge){ try{ window.okxBridge.storeSet(k, String(v)); return; }catch(e){} } try{ raw.setItem(k,v); }catch(e){} },
    removeItem: function(k){ if(hasBridge){ try{ window.okxBridge.storeSet(k, null); return; }catch(e){} } try{ raw.removeItem(k); }catch(e){} },
    clear: function(){ if(hasBridge){ try{ window.okxBridge.storeClear(); return; }catch(e){} } try{ raw.clear(); }catch(e){} }
  };
  if(hasBridge){ document.documentElement.classList.add('electron'); }
})();
</script>
"""


def main():
    if not os.path.exists(SRC):
        sys.exit("找不到网页版产物: " + SRC)
    src = open(SRC, encoding="utf-8").read()

    start = src.index("<script>")
    end = src.rindex("</script>")
    body = src[start:end].replace("localStorage.", "LS.")
    out = src[:start] + body + src[end:]
    out = out.replace("</head>", BRIDGE + "</head>", 1)

    os.makedirs(os.path.dirname(DST), exist_ok=True)
    open(DST, "w", encoding="utf-8").write(out)
    print("built", DST, len(out), "chars")


if __name__ == "__main__":
    main()
