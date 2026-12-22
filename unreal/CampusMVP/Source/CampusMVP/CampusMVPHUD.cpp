#include "CampusMVPHUD.h"

#include "CampusMVPCharacter.h"
#include "Engine/Canvas.h"
#include "Engine/Engine.h"
#include "GameFramework/PlayerController.h"

void ACampusMVPHUD::DrawHUD()
{
    Super::DrawHUD();

    const APlayerController* Controller = GetOwningPlayerController();
    const ACampusMVPCharacter* Player = Controller ? Cast<ACampusMVPCharacter>(Controller->GetPawn()) : nullptr;
    if (!Canvas || !Player || !GEngine)
    {
        return;
    }

    UFont* const Font = GEngine->GetSmallFont();
    static const FLinearColor Panel(0.025f, 0.045f, 0.06f, 0.88f);
    static const FLinearColor Mint(0.48f, 0.94f, 0.72f);
    static const FString Title(TEXT("FAST LAHORE  /  CAMPUS WALK"));
    static const FString Objective(TEXT("Follow the route markers from Gate-5 to Eng Lab 1."));
    static const FString Complete(TEXT("Checked in at Eng Lab 1. Keep exploring the route."));
    static const FString CheckInPrompt(TEXT("E  Check in at Eng Lab 1"));
    static const FString Controls(TEXT("WASD Move   Mouse Look   Shift Sprint   Space Jump   V Camera   C Level View"));

    DrawRect(Panel, 16.f, 16.f, 435.f, 66.f);
    DrawText(Title, Mint, 28.f, 24.f, Font, 1.15f);
    DrawText(Player->HasCheckedIn() ? Complete : Objective, FLinearColor::White, 28.f, 52.f, Font);

    const float CenterX = Canvas->SizeX * 0.5f;
    const float CenterY = Canvas->SizeY * 0.5f;
    DrawLine(CenterX - 4.f, CenterY, CenterX + 4.f, CenterY, FLinearColor::White, 1.f);
    DrawLine(CenterX, CenterY - 4.f, CenterX, CenterY + 4.f, FLinearColor::White, 1.f);

    if (Player->CanCheckIn())
    {
        DrawRect(Panel, CenterX - 98.f, CenterY + 20.f, 196.f, 27.f);
        DrawText(CheckInPrompt, Mint, CenterX - 87.f, CenterY + 26.f, Font);
    }

    const float FooterY = Canvas->SizeY - 39.f;
    DrawRect(Panel, 16.f, FooterY, 515.f, 25.f);
    DrawText(Controls, FLinearColor::White, 27.f, FooterY + 6.f, Font);

    if (Player->ShowsDebug())
    {
        const FVector Position = Player->GetActorLocation() / 100.f;
        const FRotator Rotation = Player->GetControlRotation().GetNormalized();
        const FString DebugLine = FString::Printf(TEXT("X %.2f  Y %.2f  Z %.2f m   Yaw %.1f  Pitch %.1f"),
            Position.X, Position.Y, Position.Z, Rotation.Yaw, Rotation.Pitch);
        DrawRect(Panel, 16.f, 92.f, 435.f, 25.f);
        DrawText(DebugLine, Mint, 28.f, 98.f, Font);
    }
}
