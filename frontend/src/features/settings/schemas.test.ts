import { describe, expect, it } from 'vitest'
import { bankSchema, branchSchema, companySchema, roleSchema, userSchema } from './schemas'

const company = {
  name: 'Mostrar Pack', legalName: '', stateCode: '33', gstin: '33ABCDE1234F1Z7', pan: 'ABCDE1234F',
  line1: '', line2: '', city: 'Coimbatore', pinCode: '641105', phone: '', email: '', website: '',
}

const errorsOf = (result: { success: boolean; error?: { issues: Array<{ path: PropertyKey[] }> } }) =>
  result.success ? [] : result.error!.issues.map((i) => String(i.path[0]))

describe('settings form rules (task 0.7)', () => {
  it('accepts a full company and leaves optional boxes blank', () => {
    expect(errorsOf(companySchema.safeParse(company))).toEqual([])
    expect(errorsOf(companySchema.safeParse({ ...company, gstin: '', pan: '', pinCode: '' }))).toEqual([])
  })

  it('checks GSTIN against state and PAN', () => {
    expect(errorsOf(companySchema.safeParse({ ...company, stateCode: '32' }))).toContain('gstin')
    expect(errorsOf(companySchema.safeParse({ ...company, pan: 'ZZZZZ9999Z' }))).toContain('pan')
    expect(errorsOf(companySchema.safeParse({ ...company, pinCode: '041105' }))).toContain('pinCode')
  })

  it('checks bank details', () => {
    const errors = errorsOf(bankSchema.safeParse({ bankName: 'HDFC', accountNumber: '12', ifsc: 'HDFC1234', branchName: '', upiId: 'bad' }))
    expect(errors).toEqual(expect.arrayContaining(['accountNumber', 'ifsc', 'upiId']))
  })

  it('needs a state for a branch GSTIN', () => {
    const branch = { name: 'Thrissur', code: 'TCR', line1: '', line2: '', city: '', pinCode: '', stateCode: '', gstin: '32ABCDE1234F1Z9', phone: '', isActive: true }
    expect(errorsOf(branchSchema.safeParse(branch))).toContain('stateCode')
    expect(errorsOf(branchSchema.safeParse({ ...branch, code: 'TC R' }))).toContain('code')
  })
})

describe('user and role form rules (task 0.8)', () => {
  const user = { fullName: 'Priya Raman', email: 'priya@mostrarpack.com', mobile: '+91 98470 12345', roleIds: [2], defaultBranchId: '1', allowedBranchIds: [], isActive: true, password: 'Welcome2026' }
  const role = { name: 'Showroom staff', description: '', canSeeCost: false, maxDiscountPercent: '5', poApprovalLimit: '', grants: [] }

  it('needs a temporary password only for a new user', () => {
    expect(errorsOf(userSchema(true).safeParse(user))).toEqual([])
    expect(errorsOf(userSchema(true).safeParse({ ...user, password: 'Welcomeabc' }))).toEqual(['password'])
    expect(errorsOf(userSchema(false).safeParse({ ...user, password: '' }))).toEqual([])
  })

  it('checks the mobile number and asks for at least one role', () => {
    expect(errorsOf(userSchema(false).safeParse({ ...user, mobile: '12345', roleIds: [] }))).toEqual(['mobile', 'roleIds'])
  })

  it('treats a blank limit as no limit and keeps discounts within 100%', () => {
    expect(errorsOf(roleSchema.safeParse(role))).toEqual([])
    expect(errorsOf(roleSchema.safeParse({ ...role, maxDiscountPercent: '120', poApprovalLimit: '-5' }))).toEqual(['maxDiscountPercent', 'poApprovalLimit'])
  })
})
