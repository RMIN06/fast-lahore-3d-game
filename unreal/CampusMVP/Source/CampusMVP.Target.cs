using UnrealBuildTool;

public class CampusMVPTarget : TargetRules
{
    public CampusMVPTarget(TargetInfo Target) : base(Target)
    {
        Type = TargetType.Game;
        DefaultBuildSettings = BuildSettingsVersion.Latest;
        IncludeOrderVersion = EngineIncludeOrderVersion.Latest;
        ExtraModuleNames.Add("CampusMVP");
    }
}
