"""在 GIMP 的 python-fu-eval 批次環境中產生測試素材。"""
import os
from gi.repository import Gio, Gimp

folder = os.environ["TIEFSEE_FIXTURE_DIR"]
source = Gio.File.new_for_path(os.path.join(folder, "colors-alpha.png"))
image = Gimp.file_load(Gimp.RunMode.NONINTERACTIVE, source)
if image is None:
    raise RuntimeError("載入來源圖片失敗")

layer = image.get_layers()[0]
layer.set_name("Color blocks")
copy = layer.copy()
copy.set_name("Duplicate alpha layer")
if not image.insert_layer(copy, None, 0):
    raise RuntimeError("建立第二圖層失敗")

xcf = Gio.File.new_for_path(os.path.join(folder, "gimp-alpha-layers.xcf"))
if not Gimp.file_save(Gimp.RunMode.NONINTERACTIVE, image, xcf):
    raise RuntimeError("儲存 XCF 失敗")

psd = Gio.File.new_for_path(os.path.join(folder, "gimp-alpha-layers.psd"))
procedure = Gimp.get_pdb().lookup_procedure("file-psd-export")
config = procedure.create_config()
config.set_property("run-mode", Gimp.RunMode.NONINTERACTIVE)
config.set_property("image", image)
config.set_property("file", psd)
result = procedure.run(config)
if result.index(0) != Gimp.PDBStatusType.SUCCESS:
    raise RuntimeError(f"匯出 PSD 失敗：{result.index(0)}")

print("Created XCF and PSD with two transparent layers")
image.delete()
