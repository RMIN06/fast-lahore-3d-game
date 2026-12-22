#include "CampusMVPGameMode.h"

#include "CampusMVPCharacter.h"
#include "CampusMVPHUD.h"

ACampusMVPGameMode::ACampusMVPGameMode()
{
    DefaultPawnClass = ACampusMVPCharacter::StaticClass();
    HUDClass = ACampusMVPHUD::StaticClass();
}
