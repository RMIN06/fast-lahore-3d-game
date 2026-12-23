#pragma once

#include "CoreMinimal.h"
#include "GameFramework/Character.h"
#include "CampusMVPCharacter.generated.h"

class UCameraComponent;
class USpringArmComponent;
class UStaticMeshComponent;

UCLASS()
class CAMPUSMVP_API ACampusMVPCharacter : public ACharacter
{
    GENERATED_BODY()

public:
    ACampusMVPCharacter();
    bool CanCheckIn() const;
    bool HasCheckedIn() const { return bCheckedIn; }
    bool ShowsDebug() const { return bShowDebug; }

protected:
    virtual void BeginPlay() override;
    virtual void SetupPlayerInputComponent(UInputComponent* PlayerInputComponent) override;

private:
    void MoveForward(float Value);
    void MoveRight(float Value);
    void TurnMouse(float Value);
    void LookMouse(float Value);
    void TurnKeys(float Value);
    void LevelView();
    void ToggleDebug();
    void StartSprint();
    void EndSprint();
    void ToggleCamera();
    void CheckIn();

    UPROPERTY()
    TObjectPtr<USpringArmComponent> CameraArm;

    UPROPERTY()
    TObjectPtr<UCameraComponent> ViewCamera;

    UPROPERTY()
    TObjectPtr<UStaticMeshComponent> PlayerMarker;

    TWeakObjectPtr<AActor> CheckInPoint;
    bool bCheckedIn = false;
    bool bThirdPerson = false;
    bool bShowDebug = false;
};
