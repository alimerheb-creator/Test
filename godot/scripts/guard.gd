extends Node
## Crash recovery (Windows): a mark is left while the game runs and taken away when it closes properly. If it's still
## there at the next start, the game crashed: it restarts with a simpler way of drawing (Forward+, then Mobile, then
## Compatibility) and on LOW. Choosing HIGH or ULTRA in the menu goes back to Forward+ from the next start.

const FILE := "user://run.cfg"
const STEPS := ["forward_plus", "mobile", "gl_compatibility"]
const DRIVERS := ["", "vulkan", "opengl3"]
static var _begun := false  # (once per run: changing maps builds the battle again)


## Called before anything is built. True if the game is restarting itself, so there's nothing more to do.
static func start(tree: SceneTree, method: String) -> bool:
	if _begun or not (OS.has_feature("windows") and not OS.has_feature("editor") or OS.has_environment("SF_GUARD")):
		return false
	_begun = true
	var cf := ConfigFile.new()
	cf.load(FILE)
	var step: int = clampi(cf.get_value("run", "step", 0), 0, 2)
	if cf.get_value("run", "open", false):
		# it didn't close properly last time
		step = mini(step + 1, 2)
		cf.set_value("run", "low", true)
	cf.set_value("run", "step", step)
	var restarted := OS.get_cmdline_user_args().has("--guard")
	if STEPS.find(method) < step and not restarted:
		cf.set_value("run", "open", false)
		cf.save(FILE)
		var args := ["--rendering-method", STEPS[step], "--rendering-driver", DRIVERS[step], "--", "--guard"]
		args.append_array(OS.get_cmdline_user_args())
		if OS.has_environment("SF_GUARD"):
			print("GUARD restart ", args)
		OS.create_process(OS.get_executable_path(), args)
		tree.quit()
		return true
	cf.set_value("run", "open", true)
	cf.save(FILE)
	return false


## Whether the last run crashed, so this one should start on LOW (asked once).
static func low() -> bool:
	var cf := ConfigFile.new()
	if cf.load(FILE) != OK or not cf.get_value("run", "low", false):
		return false
	cf.set_value("run", "low", false)
	cf.save(FILE)
	return true


## The player chose a quality level: HIGH or ULTRA goes back to the full way of drawing at the next start.
static func chose(q: int) -> void:
	var cf := ConfigFile.new()
	if cf.load(FILE) == OK and q >= 2:
		cf.set_value("run", "step", 0)
		cf.save(FILE)


func _notification(what: int) -> void:
	if what == NOTIFICATION_WM_CLOSE_REQUEST:
		closed()


## The game is closing properly.
static func closed() -> void:
	var cf := ConfigFile.new()
	if cf.load(FILE) == OK:
		cf.set_value("run", "open", false)
		cf.save(FILE)
