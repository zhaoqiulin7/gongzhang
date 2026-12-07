#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""
工账 · ADB 调试助手（中文）

用途：在手机已连接、已开启 USB 调试的情况下，通过 ADB 完成常用调试操作。

功能：
  1. 检测 ADB 与设备连接状态（含未授权、离线、无权限）
  2. 检查 USB 调试 / adb_enabled 状态
  3. 列出设备型号、系统版本、API、ABI
  4. 安装 APK（可选授予运行时权限）
  5. 执行 Shell 命令
  6. 推送 / 拉取文件
  7. 实时查看 logcat
  8. 重启 adb 服务

用法：
  python adb_tool.py                     # 交互菜单
  python adb_tool.py status              # 设备与调试状态
  python adb_tool.py devices             # 设备列表
  python adb_tool.py install app.apk     # 覆盖安装
  python adb_tool.py shell "getprop ro.product.model"
  python adb_tool.py push local.txt /sdcard/Download/
  python adb_tool.py pull /sdcard/Download/a.txt ./a.txt
  python adb_tool.py logcat AndroidRuntime
  python adb_tool.py logcat --clear

可选参数：
  --serial <设备序列号>   多设备时指定目标
  --adb <adb 路径>        自定义 adb 可执行文件

退出码：
  0 成功；1 参数/环境错误；2 未检测到设备；3 设备未授权或离线；4 ADB 执行失败
"""

from __future__ import annotations

import argparse
import os
import shutil
import subprocess
import sys

ADB = ""            # 解析后的 adb 路径
CURRENT_SERIAL = None

STATE_CN = {
    "device": "已授权，可调试",
    "unauthorized": "未授权（需在手机上点“允许”）",
    "offline": "离线（需重新插拔或重启 adb）",
    "recovery": "recovery 模式",
    "sideload": "sideload 模式",
    "bootloader": "bootloader 模式",
    "no permissions": "无权限（检查 udev/驱动）",
}

INSTALL_ERRORS = {
    "INSTALL_FAILED_UPDATE_INCOMPATIBLE": "新旧包签名不一致，需先卸载旧版（会清除应用数据）",
    "INSTALL_FAILED_VERSION_DOWNGRADE": "目标版本低于已安装版本，请提高 versionCode",
    "INSTALL_FAILED_INSUFFICIENT_STORAGE": "手机存储空间不足",
    "INSTALL_FAILED_USER_RESTRICTED": "手机系统限制安装，请在开发者选项中允许“USB 安装”",
    "INSTALL_FAILED_OLDER_SDK": "手机系统版本低于应用 minSdk",
    "INSTALL_FAILED_NO_MATCHING_ABIS": "应用 ABI 与手机不匹配",
    "INSTALL_FAILED_TEST_ONLY": "安装包是 testOnly，请使用正式构建",
}


class AdbError(Exception):
    """带中文处理建议的 ADB 错误。"""

    def __init__(self, message: str, hint: str = "", code: int = 4):
        super().__init__(message)
        self.message = message
        self.hint = hint
        self.code = code


def _print(tag: str, msg: str) -> None:
    print(f"[{tag}] {msg}")


def ok(msg: str) -> None:
    _print("成功", msg)


def info(msg: str) -> None:
    _print("信息", msg)


def warn(msg: str) -> None:
    _print("提示", msg)


def fail(err: AdbError) -> None:
    _print("失败", err.message)
    if err.hint:
        print("       处理建议：" + err.hint)


def find_adb(explicit: str | None = None) -> str:
    """按 显式参数 → ADB_PATH → PATH → Android SDK 默认目录 查找 adb。"""
    candidates: list[str] = []
    if explicit:
        candidates.append(explicit)
    env_path = os.environ.get("ADB_PATH")
    if env_path:
        candidates.append(env_path)
    which = shutil.which("adb")
    if which:
        candidates.append(which)
    local = os.environ.get("LOCALAPPDATA")
    if local:
        candidates.append(os.path.join(local, "Android", "Sdk", "platform-tools", "adb.exe"))
    candidates.append(os.path.join(os.environ.get("ANDROID_HOME", ""), "platform-tools", "adb"))
    candidates.append(os.path.join(os.environ.get("ANDROID_SDK_ROOT", ""), "platform-tools", "adb"))

    seen = set()
    for path in candidates:
        if not path:
            continue
        full = os.path.abspath(path)
        if full in seen:
            continue
        seen.add(full)
        if os.path.isfile(full):
            return full
    raise AdbError(
        "找不到 adb 可执行文件",
        "安装 Android SDK Platform-Tools，或设置环境变量 ADB_PATH，或用 --adb 指定完整路径",
        1,
    )


def _decode(data: bytes | None) -> str:
    if not data:
        return ""
    return data.decode("utf-8", errors="replace").strip()


def adb(args: list[str], serial: str | None = None, timeout: int = 40, check: bool = True) -> str:
    """执行 adb 命令；check=True 时遇到常见设备错误转换为中文异常。"""
    cmd = [ADB]
    if serial:
        cmd += ["-s", serial]
    cmd += args
    try:
        proc = subprocess.run(cmd, capture_output=True, timeout=timeout)
    except FileNotFoundError:
        raise AdbError("adb 无法执行", "确认 ADB_PATH/--adb 指向真实可执行文件", 1)
    except subprocess.TimeoutExpired:
        raise AdbError(
            f"命令执行超时（{timeout} 秒）",
            "设备可能无响应：解锁手机、重新插拔数据线，或执行“重启 adb 服务”",
        )
    except OSError as exc:
        raise AdbError(f"启动 adb 失败：{exc}", "检查路径权限与杀毒软件拦截", 1)

    out = _decode(proc.stdout)
    err = _decode(proc.stderr)
    text = (out + "\n" + err).strip()
    low = text.lower()

    if check:
        if "unauthorized" in low:
            raise AdbError(
                "设备未授权",
                "解锁手机，在弹窗中点“允许 USB 调试”；建议勾选“始终允许这台计算机”",
                3,
            )
        if "device offline" in low:
            raise AdbError(
                "设备离线",
                "重新插拔数据线，或执行“重启 adb 服务”；无线调试请确认网络",
                3,
            )
        if "no devices/emulators found" in low or "device not found" in low:
            raise AdbError(
                "没有可用的设备",
                "确认数据线连接、USB 调试已开启、驱动已安装；可先执行“查看设备”",
                2,
            )
        if "no permissions" in low:
            raise AdbError(
                "当前系统账号无权访问设备",
                "Windows 请安装手机驱动；Linux 需配置 udev 规则后重新插拔",
                3,
            )
        if proc.returncode != 0:
            raise AdbError(text or f"adb 返回码 {proc.returncode}", "可执行“重启 adb 服务”后重试", 4)
    return text


def list_devices() -> list[dict]:
    """解析 adb devices -l。"""
    text = adb(["devices", "-l"], check=False)
    devices = []
    for line in text.splitlines():
        line = line.strip()
        if not line or line.startswith("List of devices") or line.startswith("*"):
            continue
        parts = line.split()
        if len(parts) < 2:
            continue
        state = parts[1]
        extras = {}
        for item in parts[2:]:
            if ":" in item:
                key, val = item.split(":", 1)
                extras[key] = val
        devices.append({"serial": parts[0], "state": state, "extra": extras})
    return devices


def device_props(serial: str) -> dict:
    keys = {
        "model": "ro.product.model",
        "brand": "ro.product.brand",
        "release": "ro.build.version.release",
        "sdk": "ro.build.version.sdk",
        "abi": "ro.product.cpu.abi",
    }
    values = {}
    for name, prop in keys.items():
        try:
            values[name] = adb(["shell", "getprop", prop], serial=serial, check=False) or "未知"
        except AdbError:
            values[name] = "未知"
    try:
        enabled = adb(["shell", "settings", "get", "global", "adb_enabled"], serial=serial, check=False)
        usb = adb(["shell", "getprop", "sys.usb.config"], serial=serial, check=False)
    except AdbError:
        enabled, usb = "", ""
    values["adb_enabled"] = enabled.strip() or "未知"
    values["usb_config"] = usb.strip() or "未知"
    return values


def select_device(serial: str | None = None) -> dict:
    """选择唯一设备；未授权/离线/多设备时给出明确中文提示。"""
    devices = list_devices()
    if not devices:
        raise AdbError(
            "未检测到任何设备",
            "① 换一根支持数据传输的线；② 手机开启“开发者选项 → USB 调试”；"
            "③ 解锁手机并允许调试授权；④ Windows 安装手机驱动；⑤ 无线调试需 adb connect",
            2,
        )

    if serial:
        matched = [d for d in devices if d["serial"] == serial]
        if not matched:
            raise AdbError(
                f"未找到序列号为 {serial} 的设备",
                "执行“查看设备”获取正确序列号；模拟器通常为 emulator-5554",
                2,
            )
        chosen = matched[0]
    else:
        online = [d for d in devices if d["state"] == "device"]
        if len(online) == 1:
            chosen = online[0]
        elif len(online) > 1:
            names = "、".join(d["serial"] for d in online)
            raise AdbError(
                f"检测到多台可用设备：{names}",
                "使用 --serial 指定目标，或在交互菜单中先选择当前设备",
                2,
            )
        else:
            chosen = devices[0]

    state = chosen["state"]
    if state == "unauthorized":
        raise AdbError(
            f"设备 {chosen['serial']} 未授权",
            "解锁手机，在“允许 USB 调试吗？”弹窗点“允许”，建议勾选“始终允许”",
            3,
        )
    if state == "offline":
        raise AdbError(
            f"设备 {chosen['serial']} 处于离线状态",
            "重新插拔数据线，或执行“重启 adb 服务”；仍失败可重启手机",
            3,
        )
    if state != "device":
        raise AdbError(
            f"设备 {chosen['serial']} 状态异常：{STATE_CN.get(state, state)}",
            "确认手机已正常开机并处于系统桌面，而不是 recovery/bootloader",
            3,
        )
    return chosen


def adb_version() -> str:
    text = adb(["version"], check=False)
    return text.splitlines()[0] if text else "未知版本"


def cmd_devices() -> int:
    devices = list_devices()
    info(f"ADB：{ADB}")
    info(f"版本：{adb_version()}")
    if not devices:
        raise AdbError(
            "未检测到任何设备",
            "① 数据线支持数据传输；② 开发者选项中的 USB 调试已开启；③ 手机弹窗已允许；"
            "④ Windows 驱动正常；⑤ 无线调试先执行 adb connect",
            2,
        )
    print("")
    print(f"共 {len(devices)} 台：")
    for idx, dev in enumerate(devices, 1):
        state_cn = STATE_CN.get(dev["state"], dev["state"])
        model = dev["extra"].get("model", "")
        print(f"  {idx}. {dev['serial']}  {model}  状态：{state_cn}")
    return 0


def cmd_status() -> int:
    devices = list_devices()
    info(f"ADB：{ADB}（{adb_version()}）")
    if not devices:
        raise AdbError(
            "未检测到设备，无法读取调试状态",
            "先解决连接：数据线、USB 调试开关、授权弹窗、驱动；无线调试需 adb connect",
            2,
        )
    for dev in devices:
        serial = dev["serial"]
        state_cn = STATE_CN.get(dev["state"], dev["state"])
        print("")
        print(f"设备：{serial}")
        print(f"  连接状态：{state_cn}")
        if dev["state"] != "device":
            if dev["state"] == "unauthorized":
                warn("请在手机上点“允许 USB 调试”，否则无法读取型号与调试开关")
            continue
        props = device_props(serial)
        print(f"  型号：{props['brand']} {props['model']}")
        print(f"  系统：Android {props['release']}（API {props['sdk']}，{props['abi']}）")
        enabled = props["adb_enabled"]
        if enabled == "1":
            ok("USB 调试：已开启（adb_enabled=1）")
        elif enabled == "0":
            warn("USB 调试：系统记录为关闭（adb_enabled=0），但当前连接可用；请确认开发者选项")
        else:
            warn(f"USB 调试：无法读取（adb_enabled={enabled}）")
        print(f"  USB 配置：{props['usb_config']}")
    return 0


def resolve_serial(serial: str | None) -> str:
    return select_device(serial)["serial"]


def cmd_install(apk: str, serial: str | None, grant: bool = False) -> int:
    if not os.path.isfile(apk):
        raise AdbError(f"安装包不存在：{apk}", "检查路径，或把 APK 拖入终端自动补全", 1)
    if not apk.lower().endswith(".apk"):
        warn("文件扩展名不是 .apk，仍尝试安装")
    target = resolve_serial(serial)
    info(f"正在安装到 {target}：{os.path.basename(apk)}")
    args = ["install", "-r"]
    if grant:
        args.append("-g")
    args.append(apk)
    text = adb(args, serial=target, timeout=300, check=False)
    low = text.lower()
    if "success" in low:
        ok("安装完成")
        return 0
    if "doesn't end .apk" in low or "doesn't end .apex" in low:
        raise AdbError("选择的文件不是 .apk 安装包", "请选择构建产物中的 gongzhang-webview-x.y.z.apk", 1)
    for code, reason in INSTALL_ERRORS.items():
        if code.lower() in low:
            raise AdbError(f"安装失败：{reason}", f"原始信息：{text}", 4)
    if "device offline" in low or "unauthorized" in low:
        raise AdbError("安装过程中设备断开或未授权", "重新连接并允许调试后重试", 3)
    raise AdbError(f"安装失败：{text or '未知原因'}", "确认 APK 完整、签名一致、存储充足", 4)


def cmd_shell(command: str, serial: str | None, timeout: int = 60) -> int:
    if not command or not command.strip():
        raise AdbError("Shell 命令为空", "例如：adb shell getprop ro.product.model", 1)
    target = resolve_serial(serial)
    out = adb(["shell", command], serial=target, timeout=timeout, check=False)
    print(out if out else "（命令执行成功，无输出）")
    return 0


def normalize_remote(path: str) -> str:
    """修正 Git Bash/MSYS 把 /sdcard 改写成 C:/Program Files/Git/sdcard 的问题。"""
    if not path:
        return path
    fixed = path.replace("\\", "/")
    marker = "/Program Files/Git"
    if marker in fixed and len(fixed) > len(marker):
        return "/" + fixed.split(marker, 1)[1].lstrip("/")
    marker2 = "/Git/"
    if marker2 in fixed and not fixed.startswith("/"):
        return "/" + fixed.split(marker2, 1)[1]
    return path


def cmd_push(local: str, remote: str, serial: str | None) -> int:
    if not os.path.exists(local):
        raise AdbError(f"本地路径不存在：{local}", "检查文件或目录路径", 1)
    target = resolve_serial(serial)
    remote = normalize_remote(remote)
    info(f"推送 {local} → {remote}")
    out = adb(["push", local, remote], serial=target, timeout=600, check=False)
    if "error" in out.lower() or "failed" in out.lower():
        raise AdbError(f"推送失败：{out}", "确认远端目录存在且有写权限，例如 /sdcard/Download/", 4)
    ok("推送完成")
    return 0


def cmd_pull(remote: str, local: str | None, serial: str | None) -> int:
    target = resolve_serial(serial)
    remote = normalize_remote(remote)
    dest = local or os.path.basename(remote.rstrip("/")) or "pulled_file"
    info(f"拉取 {remote} → {dest}")
    out = adb(["pull", remote, dest], serial=target, timeout=600, check=False)
    low = out.lower()
    if "error" in low or "does not exist" in low or "failed" in low:
        raise AdbError(f"拉取失败：{out}", "确认远端路径存在；目录拉取需有读权限", 4)
    ok(f"拉取完成：{dest}")
    return 0


def cmd_logcat(serial: str | None, flt: str | None = None, clear: bool = False) -> int:
    target = resolve_serial(serial)
    if clear:
        adb(["logcat", "-c"], serial=target, check=False)
        ok("已清空日志缓冲区")
    cmd = [ADB, "-s", target, "logcat", "-v", "time"]
    if flt:
        cmd.append(flt)
    info("开始输出日志，按 Ctrl+C 停止")
    try:
        proc = subprocess.Popen(cmd, stdout=subprocess.PIPE, stderr=subprocess.STDOUT, bufsize=0)
    except OSError as exc:
        raise AdbError(f"无法启动 logcat：{exc}", "确认 adb 可用且设备在线", 4)
    try:
        while True:
            chunk = proc.stdout.readline() if proc.stdout else b""
            if not chunk:
                break
            sys.stdout.write(chunk.decode("utf-8", errors="replace"))
            sys.stdout.flush()
    except KeyboardInterrupt:
        info("已停止查看日志")
    finally:
        proc.terminate()
    return 0


def cmd_restart() -> int:
    info("正在重启 adb 服务…")
    adb(["kill-server"], check=False)
    adb(["start-server"], check=False)
    ok("adb 服务已重启，可重新执行“查看设备”")
    return 0


def interactive() -> int:
    global CURRENT_SERIAL
    print("=" * 52)
    print(" 工账 · ADB 调试助手")
    print("=" * 52)
    try:
        cmd_devices()
    except AdbError as err:
        fail(err)
        info("可先处理连接问题，再回到菜单重试")
    while True:
        serial_text = CURRENT_SERIAL or "自动"
        print("")
        print(f"当前设备：{serial_text}")
        print("  1. 查看设备与调试状态")
        print("  2. 选择当前设备")
        print("  3. 安装 APK")
        print("  4. 执行 Shell 命令")
        print("  5. 推送文件到手机")
        print("  6. 从手机拉取文件")
        print("  7. 查看实时日志")
        print("  8. 重启 adb 服务")
        print("  0. 退出")
        choice = input("请选择操作：").strip()
        if choice in ("0", "q", "Q"):
            info("已退出")
            return 0
        try:
            if choice == "1":
                cmd_status()
            elif choice == "2":
                devices = list_devices()
                if not devices:
                    raise AdbError("没有可选择设备", "先连接手机并开启 USB 调试", 2)
                for idx, dev in enumerate(devices, 1):
                    print(f"  {idx}. {dev['serial']}  {STATE_CN.get(dev['state'], dev['state'])}")
                pick = input("输入序号（回车取消）：").strip()
                if pick.isdigit() and 1 <= int(pick) <= len(devices):
                    CURRENT_SERIAL = devices[int(pick) - 1]["serial"]
                    ok(f"当前设备已切换为 {CURRENT_SERIAL}")
                else:
                    info("已取消")
            elif choice == "3":
                apk = input("APK 路径：").strip().strip('"')
                grant = input("是否授予运行时权限？(y/N)：").strip().lower() == "y"
                cmd_install(apk, CURRENT_SERIAL, grant)
            elif choice == "4":
                command = input("Shell 命令（如 getprop ro.product.model）：").strip()
                cmd_shell(command, CURRENT_SERIAL)
            elif choice == "5":
                local = input("本地文件/目录：").strip().strip('"')
                remote = input("手机目标路径（如 /sdcard/Download/）：").strip()
                cmd_push(local, remote, CURRENT_SERIAL)
            elif choice == "6":
                remote = input("手机文件路径：").strip()
                local = input("保存到本地（回车用同名）：").strip().strip('"') or None
                cmd_pull(remote, local, CURRENT_SERIAL)
            elif choice == "7":
                flt = input("过滤关键字（回车看全部，如 AndroidRuntime）：").strip() or None
                cmd_logcat(CURRENT_SERIAL, flt)
            elif choice == "8":
                cmd_restart()
            else:
                warn("请输入 0–8 之间的序号")
        except AdbError as err:
            fail(err)
        except Exception as exc:  # 保底，避免菜单崩溃
            fail(AdbError(f"未预期的错误：{exc}", "可重启 adb 服务或重新运行本工具", 4))


def build_parser() -> argparse.ArgumentParser:
    parser = argparse.ArgumentParser(
        description="工账 ADB 调试助手：检测设备、安装应用、执行命令、推拉文件、查看日志。",
        formatter_class=argparse.RawDescriptionHelpFormatter,
        epilog="示例：\n"
               "  python adb_tool.py status\n"
               "  python adb_tool.py install app.apk --grant\n"
               "  python adb_tool.py shell \"getprop ro.build.version.release\"\n"
               "  python adb_tool.py push a.txt /sdcard/Download/\n"
               "  python adb_tool.py logcat AndroidRuntime",
    )
    parser.add_argument("--serial", help="目标设备序列号（多设备时必填）")
    parser.add_argument("--adb", help="adb 可执行文件路径")
    sub = parser.add_subparsers(dest="command")

    sub.add_parser("devices", help="列出已连接设备")
    sub.add_parser("status", help="查看连接与 USB 调试状态")

    p_install = sub.add_parser("install", help="安装 APK")
    p_install.add_argument("apk", help="APK 文件路径")
    p_install.add_argument("-g", "--grant", action="store_true", help="安装时授予运行时权限")

    p_shell = sub.add_parser("shell", help="执行 Shell 命令")
    p_shell.add_argument("shell_command", help="要执行的命令，例如 getprop ro.product.model")

    p_push = sub.add_parser("push", help="推送文件到手机")
    p_push.add_argument("local", help="本地文件/目录")
    p_push.add_argument("remote", help="手机目标路径")

    p_pull = sub.add_parser("pull", help="从手机拉取文件")
    p_pull.add_argument("remote", help="手机文件路径")
    p_pull.add_argument("local", nargs="?", help="保存到本地（默认同名）")

    p_log = sub.add_parser("logcat", help="查看实时日志")
    p_log.add_argument("filter", nargs="?", help="过滤关键字，例如 AndroidRuntime")
    p_log.add_argument("--clear", action="store_true", help="先清空日志缓冲")

    sub.add_parser("restart", help="重启 adb 服务")
    return parser


def main(argv: list[str] | None = None) -> int:
    global ADB
    parser = build_parser()
    args = parser.parse_args(argv)

    try:
        ADB = find_adb(args.adb)
    except AdbError as err:
        fail(err)
        return err.code

    try:
        if not args.command:
            return interactive()
        if args.command == "devices":
            return cmd_devices()
        if args.command == "status":
            return cmd_status()
        if args.command == "install":
            return cmd_install(args.apk, args.serial, args.grant)
        if args.command == "shell":
            return cmd_shell(args.shell_command, args.serial)
        if args.command == "push":
            return cmd_push(args.local, args.remote, args.serial)
        if args.command == "pull":
            return cmd_pull(args.remote, args.local, args.serial)
        if args.command == "logcat":
            return cmd_logcat(args.serial, args.filter, args.clear)
        if args.command == "restart":
            return cmd_restart()
        parser.print_help()
        return 1
    except AdbError as err:
        fail(err)
        return err.code
    except KeyboardInterrupt:
        print("")
        info("已中断")
        return 130


if __name__ == "__main__":
    sys.exit(main())
