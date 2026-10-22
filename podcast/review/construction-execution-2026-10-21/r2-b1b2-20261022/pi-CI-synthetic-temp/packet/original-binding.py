"""Pure binding checks; no native release or new acquire implementation."""
import copy
import unittest
import caller
import journal_delta as j
import world

def built(test,allowed=True):
    w=world.world();test.addCleanup(w.temp.cleanup)
    old=w.journal
    journal=j.PhaseJournal(old.policy,w.initial,read_capture=old.read,binding=old.binding,
        barrier=old.barrier,budgets=w.budget,payloads=old.payloads,
        index_plans=old.index_plans,stage_deltas=old.stage_deltas)
    w.journal=journal;w.backend.journal=journal;w.backend.capture_seam=journal
    context=caller.ContextLease(caller.OwnedLease(w.f.repo/'podcast'))
    c=caller.Caller(w.backend,collector=w.f,journal=journal,lease=context,
        release_check=lambda binding:allowed,source_subject='a'*64)
    return w,c

class BindingTests(unittest.TestCase):
    def test_actual_caller_keeps_current_round(self):
        c=caller.Caller.__new__(caller.Caller)
        class Coordinator:
            def _barrier(self):pass
        c.coordinator=Coordinator();c._release_binding=lambda:None
        self.assertEqual(c.barrier(),{'round':'R18','runAllowed':True,'leaseHeld':True,'state':'OWNED'})

    def test_journal_accepts_current_round_and_refuses_old(self):
        obj=j.PhaseJournal.__new__(j.PhaseJournal)
        obj.barrier=lambda:{'round':'R18','runAllowed':True,'leaseHeld':True,'state':'OWNED'}
        obj.restore_barrier()
        obj.barrier=lambda:{'round':'R16','runAllowed':True,'leaseHeld':True,'state':'OWNED'}
        with self.assertRaises(j.original.Refused):obj.restore_barrier()

    def test_callback_replacement_cannot_supply_an_accept(self):
        w,c=built(self,allowed=False);c.release_check=lambda binding:True
        with self.assertRaisesRegex(caller.Refused,'WIRING_DRIFT'):c._release_binding()
        self.assertEqual(w.backend.history,[])

    def test_binding_cannot_be_replaced_with_other_subject(self):
        w,c=built(self);c.release_check=lambda binding:True
        c._binding['sourceSubject']='b'*64
        with self.assertRaises(caller.Refused):c._release_binding()
        self.assertEqual(w.backend.history,[])

    def test_budget_supplier_swap_is_refused(self):
        w,c=built(self);w.journal.budgets=lambda *args:None
        with self.assertRaisesRegex(caller.Refused,'WIRING_DRIFT'):c._release_binding()
        self.assertEqual(w.backend.history,[])

if __name__=='__main__':unittest.main(verbosity=2)
