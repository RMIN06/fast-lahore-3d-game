#include "CampusMVPCharacter.h"

#include "Camera/CameraComponent.h"
#include "Components/CapsuleComponent.h"
#include "Components/InputComponent.h"
#include "Components/StaticMeshComponent.h"
#include "Engine/StaticMesh.h"
#include "Engine/World.h"
#include "EngineUtils.h"
#include "GameFramework/CharacterMovementComponent.h"
#include "GameFramework/Controller.h"
#include "GameFramework/SpringArmComponent.h"
#include "UObject/ConstructorHelpers.h"

namespace
{
const FName CheckInTag(TEXT("MVPGoal"));
constexpr float WalkSpeed = 430.f;
constexpr float SprintSpeed = 650.f;
constexpr float InteractDistance = 250.f;
constexpr float MaxMouseAxisPerFrame = 8.f;
}

ACampusMVPCharacter::ACampusMVPCharacter()
{
    GetCapsuleComponent()->InitCapsuleSize(34.f, 88.f);
    BaseEyeHeight = 64.f;
    bUseControllerRotationYaw = true;

    UCharacterMovementComponent* Movement = GetCharacterMovement();
    Movement->MaxWalkSpeed = WalkSpeed;
    Movement->JumpZVelocity = 420.f;

    CameraArm = CreateDefaultSubobject<USpringArmComponent>(TEXT("CameraArm"));
    CameraArm->SetupAttachment(GetCapsuleComponent());
    CameraArm->SetRelativeLocation(FVector(0.f, 0.f, BaseEyeHeight));
    CameraArm->TargetArmLength = 0.f;
    CameraArm->bUsePawnControlRotation = true;

    ViewCamera = CreateDefaultSubobject<UCameraComponent>(TEXT("ViewCamera"));
    ViewCamera->SetupAttachment(CameraArm, USpringArmComponent::SocketName);
    ViewCamera->FieldOfView = 85.f;

    PlayerMarker = CreateDefaultSubobject<UStaticMeshComponent>(TEXT("PlayerMarker"));
    PlayerMarker->SetupAttachment(GetCapsuleComponent());
    PlayerMarker->SetCollisionEnabled(ECollisionEnabled::NoCollision);
    PlayerMarker->SetRelativeLocation(FVector(0.f, 0.f, -GetCapsuleComponent()->GetUnscaledCapsuleHalfHeight()));
    PlayerMarker->SetVisibility(false);
    PlayerMarker->SetCastShadow(false);

    static ConstructorHelpers::FObjectFinder<UStaticMesh> StudentMesh(
        TEXT("/Game/Characters/CampusStudent/StaticMeshes/CampusStudent.CampusStudent"));
    if (StudentMesh.Succeeded())
    {
        PlayerMarker->SetStaticMesh(StudentMesh.Object);
    }
}

void ACampusMVPCharacter::BeginPlay()
{
    Super::BeginPlay();
    for (TActorIterator<AActor> Actor(GetWorld()); Actor; ++Actor)
    {
        if (Actor->ActorHasTag(CheckInTag))
        {
            CheckInPoint = *Actor;
            break;
        }
    }
}

void ACampusMVPCharacter::SetupPlayerInputComponent(UInputComponent* PlayerInputComponent)
{
    Super::SetupPlayerInputComponent(PlayerInputComponent);
    PlayerInputComponent->BindAxis(TEXT("MoveForward"), this, &ACampusMVPCharacter::MoveForward);
    PlayerInputComponent->BindAxis(TEXT("MoveRight"), this, &ACampusMVPCharacter::MoveRight);
    PlayerInputComponent->BindAxis(TEXT("Turn"), this, &ACampusMVPCharacter::TurnMouse);
    PlayerInputComponent->BindAxis(TEXT("LookUp"), this, &ACampusMVPCharacter::LookMouse);
    PlayerInputComponent->BindAxis(TEXT("TurnKeys"), this, &ACampusMVPCharacter::TurnKeys);
    PlayerInputComponent->BindAction(TEXT("Interact"), IE_Pressed, this, &ACampusMVPCharacter::CheckIn);
    PlayerInputComponent->BindAction(TEXT("Jump"), IE_Pressed, this, &ACharacter::Jump);
    PlayerInputComponent->BindAction(TEXT("Jump"), IE_Released, this, &ACharacter::StopJumping);
    PlayerInputComponent->BindAction(TEXT("Sprint"), IE_Pressed, this, &ACampusMVPCharacter::StartSprint);
    PlayerInputComponent->BindAction(TEXT("Sprint"), IE_Released, this, &ACampusMVPCharacter::EndSprint);
    PlayerInputComponent->BindAction(TEXT("ToggleCamera"), IE_Pressed, this, &ACampusMVPCharacter::ToggleCamera);
    PlayerInputComponent->BindAction(TEXT("ToggleDebug"), IE_Pressed, this, &ACampusMVPCharacter::ToggleDebug);
    PlayerInputComponent->BindAction(TEXT("LevelView"), IE_Pressed, this, &ACampusMVPCharacter::LevelView);
}

void ACampusMVPCharacter::MoveForward(float Value)
{
    AddMovementInput(GetActorForwardVector(), Value);
}

void ACampusMVPCharacter::MoveRight(float Value)
{
    AddMovementInput(GetActorRightVector(), Value);
}

void ACampusMVPCharacter::TurnMouse(float Value)
{
    // Ignore raw pointer-lock warps instead of applying them as camera motion.
    if (FMath::Abs(Value) <= MaxMouseAxisPerFrame)
    {
        AddControllerYawInput(Value * 2.f);
    }
}

void ACampusMVPCharacter::LookMouse(float Value)
{
    if (FMath::Abs(Value) <= MaxMouseAxisPerFrame)
    {
        AddControllerPitchInput(Value * 2.f);
    }
}

void ACampusMVPCharacter::TurnKeys(float Value)
{
    AddControllerYawInput(Value * 90.f * GetWorld()->GetDeltaSeconds());
}

void ACampusMVPCharacter::LevelView()
{
    if (AController* PlayerController = GetController())
    {
        PlayerController->SetControlRotation(FRotator(0.f, GetControlRotation().Yaw, 0.f));
    }
}

void ACampusMVPCharacter::ToggleDebug()
{
    bShowDebug = !bShowDebug;
}

void ACampusMVPCharacter::StartSprint()
{
    GetCharacterMovement()->MaxWalkSpeed = SprintSpeed;
}

void ACampusMVPCharacter::EndSprint()
{
    GetCharacterMovement()->MaxWalkSpeed = WalkSpeed;
}

void ACampusMVPCharacter::ToggleCamera()
{
    bThirdPerson = !bThirdPerson;
    CameraArm->TargetArmLength = bThirdPerson ? 300.f : 0.f;
    CameraArm->SocketOffset = bThirdPerson ? FVector(0.f, 45.f, 16.f) : FVector::ZeroVector;
    PlayerMarker->SetVisibility(bThirdPerson);
}

bool ACampusMVPCharacter::CanCheckIn() const
{
    const AActor* Goal = CheckInPoint.Get();
    if (bCheckedIn || !Goal || FVector::DistSquared(GetActorLocation(), Goal->GetActorLocation()) >
        FMath::Square(InteractDistance))
    {
        return false;
    }

    FCollisionQueryParams QueryParams(SCENE_QUERY_STAT(CampusCheckIn), false, this);
    QueryParams.AddIgnoredActor(Goal);
    return !GetWorld()->LineTraceTestByChannel(
        GetPawnViewLocation(), Goal->GetActorLocation(), ECC_Visibility, QueryParams);
}

void ACampusMVPCharacter::CheckIn()
{
    if (CanCheckIn())
    {
        bCheckedIn = true;
        UE_LOG(LogTemp, Display, TEXT("CAMPUS_MVP CHECKED_IN"));
    }
}
