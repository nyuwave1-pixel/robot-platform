# Unity × Blender pipeline (13-phase request)

| Document | What |
|---|---|
| [PROJECT_AUDIT.md](PROJECT_AUDIT.md) | Environment, packages, assemblies, what was verified where |
| [DEVELOPMENT_ROADMAP.md](DEVELOPMENT_ROADMAP.md) | Status of all 13 phases with evidence, next steps |
| [TECH_STACK.md](TECH_STACK.md) | Choices and reasons |
| [ASSET_INVENTORY.md](ASSET_INVENTORY.md) | Assets by type, new pipeline props |
| [PERFORMANCE_BASELINE.md](PERFORMANCE_BASELINE.md) | What is measured, how the PC baseline will be taken |
| [LICENSE_AUDIT.md](LICENSE_AUDIT.md) | Phase 2 GitHub research and the licence policy |

Code: `apps/unity-studio/BlenderPipeline~/`, `Assets/Scripts/Core/{Pipeline,Audio}/`, `Assets/Scripts/Runtime/Audio/`,
`Assets/Editor/Pipeline/`, tests `Assets/Tests/EditMode/PipelineRulesTests.cs`, compile check `UnityCompileCheck~/`.

Verify (cloud or PC):

```bash
dotnet test "apps/unity-studio/CoreTests~"
python apps/unity-studio/BlenderPipeline~/test_pipeline.py
dotnet build "apps/unity-studio/UnityCompileCheck~" -p:UnityManaged=/opt/unity-ref/Editor/Data/Managed
```
