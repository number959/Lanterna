package it.starnet.polaris;

import org.junit.runner.Description;
import org.junit.runner.JUnitCore;
import org.junit.runner.Request;
import org.junit.runner.Result;
import org.junit.runner.manipulation.Filter;
import org.junit.runner.notification.Failure;
import org.junit.runner.notification.RunListener;

/** Lancia le prove date come «Classe» o «Classe#prova» e scrive l'esito di ognuna. */
public final class Prove {
    private Prove() { }

    public static void main(String[] nomi) throws Exception {
        JUnitCore j = new JUnitCore();
        j.addListener(new RunListener() {
            private boolean male;
            private long inizio;

            @Override
            public void testStarted(Description d) {
                male = false;
                inizio = System.nanoTime();
            }

            @Override
            public void testFailure(Failure f) {
                male = true;
                System.out.println("  NO " + f.getDescription().getDisplayName() + "\n" + f.getTrimmedTrace());
            }

            @Override
            public void testAssumptionFailure(Failure f) {
                male = true;
                System.out.println("  saltata " + f.getDescription().getDisplayName() + ": " + f.getMessage());
            }

            @Override
            public void testFinished(Description d) {
                if (!male) System.out.printf("  ok %s (%d ms)%n", d.getDisplayName(), (System.nanoTime() - inizio) / 1_000_000);
            }
        });
        int prove = 0, falliti = 0;
        for (String n : nomi) {
            String[] p = n.split("#");
            Request r = Request.aClass(Class.forName("it.starnet.polaris." + p[0]));
            if (p.length > 1) {
                r = r.filterWith(new Filter() {
                    @Override
                    public boolean shouldRun(Description d) {
                        return !d.isTest() || d.getMethodName().split("\\[")[0].equals(p[1]);
                    }

                    @Override
                    public String describe() {
                        return p[1];
                    }
                });
            }
            Result e = j.run(r);
            prove += e.getRunCount();
            falliti += e.getFailureCount();
        }
        System.out.println("Prove: " + prove + ", non riuscite: " + falliti);
        System.exit(falliti > 0 || prove == 0 ? 1 : 0);
    }
}
