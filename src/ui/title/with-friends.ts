/** "Play with friends" was chosen in the menu: the room opens once one stands on the campus. */
let wanted = false;
export const wishForFriends = (on: boolean) => {
  wanted = on;
};
/** True once for every wish. */
export const takeFriendsWish = (): boolean => {
  const was = wanted;
  wanted = false;
  return was;
};
