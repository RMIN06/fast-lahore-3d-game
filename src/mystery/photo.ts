/** A wish for a photo of the cat; the scene takes it in its next frame. */
export const photo: {
  wanted?: ((picture: string | undefined) => void) | undefined;
} = {};

export const takePhoto = (): Promise<string | undefined> =>
  new Promise((resolve) => {
    photo.wanted = resolve;
  });
