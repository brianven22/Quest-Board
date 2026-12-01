import { createContext, useContext } from 'react';

/** { groupId, me: {id,name,role}, isOrganizer, members, reload } */
export const GroupContext = createContext(null);
export const useGroup = () => useContext(GroupContext);
