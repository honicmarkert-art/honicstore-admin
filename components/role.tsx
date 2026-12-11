"use client"

/** The signed-in admin's role for the screens (hides buttons the server would refuse anyway). */
import { createContext, useContext } from 'react'
import type { AdminRole } from '@/lib/roles'

const RoleContext = createContext<AdminRole>('staff')
export const RoleProvider = RoleContext.Provider
export const useRole = () => useContext(RoleContext)
export const useIsOwner = () => useContext(RoleContext) === 'owner'

/** May use the documents area (owners always; staff when an owner allowed it). */
const DocumentsContext = createContext(false)
export const DocumentsProvider = DocumentsContext.Provider
export const useCanDocuments = () => useContext(DocumentsContext)

/** May see project finance Overview and Invoices (owners always; staff when an owner allowed it). */
const FinanceContext = createContext(false)
export const FinanceProvider = FinanceContext.Provider
export const useCanFinance = () => useContext(FinanceContext)
