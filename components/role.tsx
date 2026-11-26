"use client"

/** The signed-in admin's role for the screens (hides buttons the server would refuse anyway). */
import { createContext, useContext } from 'react'
import type { AdminRole } from '@/lib/roles'

const RoleContext = createContext<AdminRole>('staff')
export const RoleProvider = RoleContext.Provider
export const useRole = () => useContext(RoleContext)
export const useIsOwner = () => useContext(RoleContext) === 'owner'
