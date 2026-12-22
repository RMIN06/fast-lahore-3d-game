#pragma once

#include "CoreMinimal.h"
#include "GameFramework/HUD.h"
#include "CampusMVPHUD.generated.h"

UCLASS()
class CAMPUSMVP_API ACampusMVPHUD : public AHUD
{
    GENERATED_BODY()

    virtual void DrawHUD() override;
};
